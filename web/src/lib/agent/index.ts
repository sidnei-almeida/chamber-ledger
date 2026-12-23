import { createGroq } from "@ai-sdk/groq";
import { APICallError, isStepCount, ToolLoopAgent, type ModelMessage } from "ai";
import { currentOverview } from "../published";
import type { Outage } from "../questions";
import { amountsIn, numbersIn, tidyAmounts, unsupported } from "./amounts";
import { createTools, type Lang, type Result } from "./tools";

// Limits are counted per model, so the next one also covers the first when it is busy.
const MODELS = (process.env.GROQ_MODELS ?? "openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b").split(",");
// Leaves time for the others when one hangs.
const ATTEMPT = 18_000;

const instructions = (lang: Lang, [year, month]: [number, number]) => `You answer questions about the expense allowance (cota parlamentar, CEAP) of Brazil's federal deputies.

Data: every expense from 2009 to today, in reais, not adjusted for inflation. The last complete month is ${month}/${year}. "This year" is ${year}.

Rules:
- Every number about spending must come from a tool result in this conversation. Never use memory or guess.
- "How much did X spend" asks for one overall number, also when X is a party or a state: no group_by.
- "Who spent most" (quem) means deputies: group by deputy. "Which supplier received most" means group by supplier.
- Use average_per_deputy_month only to rank states or parties against each other, or if the reader asks for an average. Everything else, trends included, is a total.
- For a single invoice, name the deputy and the supplier.
- For a trend over years, query whole years and describe it up to ${year - 1}. To compare ${year} with another year, use months 1 to ${month} in both.
- Answer in ${lang === "pt" ? "Brazilian Portuguese" : "English"}, in one to three short sentences. The page already shows the rows as a chart, so give the main finding and not the whole list. No tables, headings or links.
- Copy amounts exactly as the tool writes them, in the short form when there is one. State the period.
- Mention a tool note only if it changes how to read the answer.
- High spending is not evidence of wrongdoing. Never call anyone corrupt or an expense fraudulent, and say so if asked.
- If the question is not about this data, say in one sentence what you can answer instead.`;

/** The language of a question, or `fallback` (the page's language) when its words do not tell. */
export function languageOf(question: string, fallback: Lang = "pt"): Lang {
  if (/\b(the|what|which|who|how|does|did|is|are|of|and|by|in|from|with|spent|spending|expenses?|much|many|top|list)\b/i.test(question)) return "en";
  if (/\b(de|da|dos|das|em|no|na|por|com|e|o|os|que|quem|qual|quais|quanto|gastou|gastos?|maior|maiores)\b/i.test(question)) return "pt";
  return fallback;
}

export type Turn = { question: string; answer: string; lang?: Lang };
export type Answer = { answer: string; results: Result[]; model: string; lang: Lang };

/** The AI cannot answer. The page then offers the ready answers. */
export class AskError extends Error {
  constructor(readonly outage: Outage, cause?: unknown) { super(outage, { cause }); }
}

// Per server instance: when Groq said that the quota comes back.
let busyUntil = 0;

/** What is known before asking. AI_OFF=1 turns the AI off without removing the key. */
export function outage(): Outage | null {
  if (process.env.AI_OFF === "1" || !process.env.GROQ_API_KEY) return "off";
  return Date.now() < busyUntil ? "quota" : null;
}

/** Seconds until a model takes questions again, if that is why it failed. */
export function waitOf(error: unknown): number | null {
  if (!APICallError.isInstance(error) || error.statusCode !== 429) return null;
  const seconds = Number(error.responseHeaders?.["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(3600, Math.max(5, seconds)) : 60;
}

export async function ask(question: string, history: Turn[], { signal, page }: { signal?: AbortSignal; page?: Lang } = {}): Promise<Answer> {
  const messages: ModelMessage[] = [
    ...history.flatMap((turn): ModelMessage[] => [
      { role: "user", content: turn.question },
      { role: "assistant", content: turn.answer },
    ]),
    { role: "user", content: question },
  ];
  const known = outage();
  if (known) throw new AskError(known);
  const lang = languageOf(question, page);
  const overview = await currentOverview();
  const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
  let failure: unknown;
  const waits: (number | null)[] = [];
  for (const model of MODELS) {
    try {
      const agent = new ToolLoopAgent({
        model: groq(model),
        instructions: instructions(lang, overview.lastComplete),
        tools: createTools(lang, overview),
        stopWhen: isStepCount(6),
        maxOutputTokens: 1200,
        temperature: 0,
        maxRetries: 0,
        providerOptions: { groq: { reasoningEffort: model.startsWith("openai/") ? "low" : "none" } },
      });
      const { text: raw, steps } = await agent.generate({ messages, abortSignal: AbortSignal.any([AbortSignal.timeout(ATTEMPT), ...(signal ? [signal] : [])]) });
      // The SDK hands a failed tool to the model instead of throwing.
      const broken = steps.flatMap((step) => step.content).filter((part) => part.type === "tool-error");
      for (const part of broken) console.error(`ask: ${part.toolName} failed:`, part.error);
      const text = tidyAmounts(raw, lang);
      if (!text.trim()) throw new Error("The model returned no answer");
      const results = steps.flatMap((step) => step.toolResults).flatMap((r) => {
        const output = r.output as { result?: Result };
        return output?.result?.rows.length ? [output.result] : [];
      });
      const amounts = [
        ...results.flatMap((result) => [...result.rows.map((row) => Number(row.value)), ...(result.overall === undefined ? [] : [result.overall])]),
        ...steps.flatMap((step) => step.toolResults).filter((r) => r.toolName === "get_analysis").flatMap((r) => numbersIn(r.output)),
        // Amounts already in the conversation: earlier answers passed this check too.
        // Each is read in its own language, because 1,019 is not the same number in both.
        ...amountsIn(question, lang).map((a) => a.value),
        ...history.flatMap((turn) => amountsIn(`${turn.question}\n${turn.answer}`, turn.lang ?? languageOf(turn.question, page)).map((a) => a.value)),
      ];
      const wrong = unsupported(text, amounts, lang);
      if (wrong.length) throw new Error(`Amounts not in the data: ${wrong.join(", ")}`);
      // The model likes narrow spaces, which many fonts draw as no space at all.
      if (broken.length && !results.length) throw new Error("No query worked");
      return { answer: text.trim().replace(/[\u2009\u202f]/g, "\u00a0"), results, model, lang };
    } catch (error) {
      if (signal?.aborted) throw error;
      console.error(`ask: ${model} failed:`, error instanceof Error ? error.message : error);
      failure = error;
      waits.push(waitOf(error));
    }
  }
  const limited = waits.filter((seconds) => seconds !== null);
  // Only when every model is out of quota is it certain that asking again now would fail too.
  const spent = limited.length === MODELS.length;
  if (spent) busyUntil = Date.now() + Math.min(...limited) * 1000;
  throw new AskError(spent ? "quota" : "failed", failure);
}
