import { STATES } from "../data";
import { currentOverview } from "../published";
import type { QuestionId } from "../questions";
import type { Answer } from "./index";
import { compileExpenses, compileSpending, type ExpensesInput, type SpendingInput } from "./query";
import { answer, type Lang, type Result } from "./tools";

const KEPT = 60 * 60_000;
const kept = new Map<string, { at: number; answer: Promise<Answer> }>();

/** A ready answer: fixed sentences around numbers queried from the database. Kept for an hour. */
export function ready(id: QuestionId, lang: Lang): Promise<Answer> {
  const key = `${id}-${lang}`, found = kept.get(key);
  if (found && Date.now() - found.at < KEPT) return found.answer;
  const answer = write(id, lang);
  kept.set(key, { at: Date.now(), answer });
  answer.catch(() => kept.delete(key));
  return answer;
}

async function write(id: QuestionId, lang: Lang): Promise<Answer> {
  const pt = lang === "pt";
  const overview = await currentOverview();
  const money = (value: number) => new Intl.NumberFormat(pt ? "pt-BR" : "en-US", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);
  const spending = (input: SpendingInput) => answer(input, false, (r) => compileSpending(input, r), { kind: "spending", measure: input.measure ?? "total", groups: input.group_by ?? [] });
  const expenses = (input: ExpensesInput) => answer(input, true, (r) => compileExpenses(input, r), { kind: "expenses", measure: "total", groups: [] });
  const reply = (text: string, ...results: Result[]): Answer => ({ answer: text, results, model: "ready", lang });
  const rows = async (output: ReturnType<typeof answer>) => {
    const done = await output;
    if ("error" in done) throw new Error(done.error);
    return done.result;
  };

  const say = (portuguese: string, english: string) => (pt ? portuguese : english);
  const percent = (value: number) => `${new Intl.NumberFormat(pt ? "pt-BR" : "en-US", { maximumFractionDigits: 1 }).format(Math.abs(value))}%`;
  const top = (result: Result) => ({ name: result.rows[0], value: money(Number(result.rows[0].value)) });

  // The year is over once its December is complete.
  const [year, last] = overview.lastComplete;
  const soFar = year * 100 + last < 202612 ? say(" até agora", " so far") : "";

  if (id === "fuel") {
    const result = await rows(spending({ from: "2024", to: "2024", group_by: ["deputy"], categories: ["fuel"] }));
    const { name, value } = top(result);
    return reply(say(
      `${name.deputy} teve o maior gasto com combustível em 2024: ${value}. Gastar mais não indica irregularidade.`,
      `${name.deputy} spent the most on fuel in 2024: ${value}. Spending more does not indicate wrongdoing.`), result);
  }
  if (id === "states") {
    const result = await rows(spending({ from: "2025", to: "2025", measure: "average_per_deputy_month", group_by: ["state"] }));
    return reply(say(
      `${STATES[String(result.rows[0].state)]} teve o maior gasto por deputado em 2025: ${top(result).value} por mês, em média. O limite muda por estado, conforme o preço da passagem até Brasília.`,
      `${STATES[String(result.rows[0].state)]} had the highest spending per deputy in 2025: ${top(result).value} a month on average. The limit varies by state with the price of a flight to Brasília.`), result);
  }
  if (id === "categories") {
    const result = await rows(spending({ from: "2026", to: "2026", group_by: ["category"] }));
    const category = overview.categories.find((c) => c.key === result.rows[0].category)?.[lang] ?? String(result.rows[0].category);
    const share = (100 * Number(result.rows[0].value)) / (result.overall ?? 1);
    return reply(say(
      `${category} é a maior categoria de 2026${soFar}: ${top(result).value}, ou ${percent(share)} de todo o gasto.`,
      `${category} is the largest category of 2026${soFar}: ${top(result).value}, or ${percent(share)} of all spending.`), result);
  }
  if (id === "companies") {
    const result = await rows(spending({ from: "2025", to: "2025", group_by: ["supplier"] }));
    const { name, value } = top(result);
    return reply(say(`Quem mais recebeu em 2025 foi ${name.supplier}, com ${value}.`, `${name.supplier} received the most in 2025, with ${value}.`), result);
  }
  if (id === "monthly") {
    const result = await rows(spending({ from: "2025", to: "2025", group_by: ["month"] }));
    const values = result.rows.map((r) => Number(r.value));
    return reply(say(
      `Em 2025, o gasto mensal ficou entre ${money(Math.min(...values))} e ${money(Math.max(...values))}.`,
      `In 2025, monthly spending ranged from ${money(Math.min(...values))} to ${money(Math.max(...values))}.`), result);
  }
  if (id === "pandemic") {
    const { gap, gapPercent, year: hit } = overview.pandemic;
    const result = await rows(spending({ from: "2018", to: "2022", group_by: ["year"] }));
    return reply(say(
      `De março a dezembro de ${hit}, o gasto ficou cerca de ${money(-gap)} abaixo do que o modelo esperava antes da pandemia, ou ${percent(gapPercent)} a menos.`,
      `From March to December ${hit}, spending was about ${money(-gap)} below what the model expected before the pandemic, or ${percent(gapPercent)} less.`), result);
  }
  if (id === "accuracy") {
    const [month, , quarter] = overview.accuracy;
    return reply(say(
      `Para o mês seguinte, o erro médio é de ${percent(month.model)}; repetir o mês anterior erra ${percent(month.naive)}. Três meses à frente, o erro sobe para ${percent(quarter.model)}.`,
      `For the next month, the average error is ${percent(month.model)}; repeating the last month misses by ${percent(month.naive)}. Three months ahead, the error rises to ${percent(quarter.model)}.`));
  }
  if (id === "election") {
    const e = overview.ceiling.elections[overview.ceiling.elections.length - 1];
    return reply(say(
      `Candidatos não podem usar a cota com divulgação nos 120 dias antes do voto. Em ${e.y}, essa despesa caiu ${percent(e.publicity)} de julho a setembro, contra março a maio, e as outras caíram ${percent(e.rest)}.`,
      `Candidates cannot spend the allowance on publicity in the 120 days before the vote. In ${e.y}, that spending fell by ${percent(e.publicity)} from July to September, against March to May, and the rest fell by ${percent(e.rest)}.`));
  }
  if (id === "parties") {
    const result = await rows(spending({ from: "2025", to: "2025", measure: "average_per_deputy_month", group_by: ["party"] }));
    const [first] = result.rows;
    return reply(pt ? `Em 2025, o ${first.party} teve o maior gasto por deputado: ${money(Number(first.value))} por mês, em média.` : `In 2025, ${first.party} spent the most per deputy: ${money(Number(first.value))} a month on average.`, result);
  }
  if (id === "publicity") {
    const result = await rows(spending({ from: "2015", to: "2026", group_by: ["year"], categories: ["publicity"] }));
    const [a, b] = [result.rows[0], result.rows[10]].map((r) => Number(r.value));
    return reply(pt ? `O gasto com divulgação foi de ${money(a)} em 2015 para ${money(b)} em 2025, sem descontar a inflação.` : `Publicity spending went from ${money(a)} in 2015 to ${money(b)} in 2025, not adjusted for inflation.`, result);
  }
  if (id === "largest") {
    const result = await rows(expenses({ from: "2026", to: "2026" }));
    const [first] = result.rows;
    return reply(pt ? `A maior despesa de 2026${soFar} é de ${money(Number(first.value))}, de ${first.deputy}, paga a ${first.supplier}.` : `The largest expense of 2026${soFar} is ${money(Number(first.value))}, by ${first.deputy}, paid to ${first.supplier}.`, result);
  }
  if (id === "december") {
    // The forecast reaches three months ahead, so for part of the year December is not in it.
    const f = overview.forecast.find((item) => item.m === 12) ?? overview.forecast[overview.forecast.length - 1];
    const month = new Date(2024, f.m - 1, 1).toLocaleDateString(pt ? "pt-BR" : "en-US", { month: "long" });
    const early = f.m === 12 ? "" : say("A previsão ainda não alcança dezembro. ", "The forecast does not reach December yet. ");
    return reply(early + say(
      `A previsão para ${month} é de ${money(f.v)}, com faixa provável de ${money(f.lo)} a ${money(f.hi)}.`,
      `The forecast for ${month} is ${money(f.v)}, with a likely range from ${money(f.lo)} to ${money(f.hi)}.`));
  }
  return id satisfies never;
}
