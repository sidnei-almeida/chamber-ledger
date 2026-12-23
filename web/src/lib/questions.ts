/** The suggested questions. Each has a ready answer (agent/ready.ts), so they work without the AI. */
export const QUESTIONS = {
  parties: ["Quais partidos gastam mais por deputado em 2025?", "Which parties spend most per deputy in 2025?"],
  fuel: ["Quem mais gastou com combustível em 2024?", "Who spent most on fuel in 2024?"],
  states: ["Quais estados têm o maior gasto por deputado em 2025?", "Which states spend most per deputy in 2025?"],
  categories: ["Em que a Câmara mais gasta em 2026?", "What does the Chamber spend most on in 2026?"],
  companies: ["Quais empresas mais receberam em 2025?", "Which companies received the most in 2025?"],
  largest: ["Qual foi a maior despesa de 2026?", "What was the largest expense of 2026?"],
  publicity: ["Como evoluiu o gasto com divulgação desde 2015?", "How has publicity spending changed since 2015?"],
  monthly: ["Como foi o gasto mês a mês em 2025?", "How did spending go month by month in 2025?"],
  pandemic: ["Quanto a pandemia mudou o gasto?", "How much did the pandemic change spending?"],
  december: ["O que esperar de dezembro?", "What should we expect in December?"],
  accuracy: ["A previsão costuma acertar?", "How accurate is the forecast?"],
  election: ["Por que o gasto cai antes da eleição?", "Why does spending fall before the election?"],
} satisfies Record<string, [pt: string, en: string]>;

export type QuestionId = keyof typeof QUESTIONS;

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const known = new Map<string, { id: QuestionId; lang: "pt" | "en" }>();
for (const [id, [pt, en]] of Object.entries(QUESTIONS) as [QuestionId, readonly [string, string]][]) {
  known.set(plain(pt), { id, lang: "pt" });
  known.set(plain(en), { id, lang: "en" });
}

/** Finds a suggested question, whatever its accents, capitals and punctuation. */
export const recognise = (text: string) => known.get(plain(text));

/** Why the AI did not answer: switched off, out of quota, or it tried and failed. */
export type Outage = "off" | "quota" | "failed";
