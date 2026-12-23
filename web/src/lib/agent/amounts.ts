import type { Lang } from "./tools";

const SCALE: Record<string, number> = {
  mil: 1e3, thousand: 1e3, k: 1e3,
  mi: 1e6, "milhão": 1e6, "milhões": 1e6, million: 1e6, m: 1e6,
  bi: 1e9, "bilhão": 1e9, "bilhões": 1e9, billion: 1e9, b: 1e9,
};

/** Rewrites amounts with spaces between thousands, which some models prefer, in the reader's notation. */
export const tidyAmounts = (text: string, lang: Lang) =>
  text.replace(/R\$\s*\d{1,3}(?:\s\d{3})+(?!\d)/g, (amount) =>
    amount.replace(/(\d)\s(?=\d{3})/g, `$1${lang === "pt" ? "." : ","}`));

/** The amounts in reais in a text, each with half a unit of its last digit as the rounding it allows. */
export function amountsIn(text: string, lang: Lang): { value: number; rounding: number; text: string }[] {
  const decimal = lang === "pt" ? "," : ".";
  return [...text.matchAll(/R\$\s*(\d(?:[\d.,]*\d)?)(?:\s*(\p{L}+))?/giu)].map(([all, digits, word]) => {
    const scale = SCALE[word?.toLowerCase() ?? ""] ?? 1;
    const [whole, fraction = ""] = digits.split(decimal);
    const value = Number(`${whole.replace(/[.,]/g, "")}.${fraction.replace(/[.,]/g, "") || 0}`);
    return { value: value * scale, rounding: (scale / 10 ** fraction.length) / 2, text: SCALE[word?.toLowerCase() ?? ""] ? all : all.slice(0, all.length - (word ? word.length : 0)).trim() };
  });
}

/**
 * Amounts that no source supports. Models sometimes copy R$ 492.050 as R$ 492,05, and
 * a wrong amount next to a deputy's name is worse than no answer. Differences and sums of
 * two amounts are accepted, because comparing is part of answering.
 */
export function unsupported(answer: string, sources: number[], lang: Lang): string[] {
  return amountsIn(answer, lang)
    .filter(({ value, rounding }) => {
      // Cutting digits instead of rounding is imprecise but not wrong.
      const near = (source: number) => Math.abs(source - value) <= rounding * 2 + 0.01;
      return !sources.some((a, i) => near(Math.abs(a)) || sources.some((b, j) => j > i && (near(Math.abs(a - b)) || near(a + b))));
    })
    .map((amount) => amount.text);
}

/** Every number inside a tool result. */
export function numbersIn(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (Array.isArray(value)) return value.flatMap(numbersIn);
  return value && typeof value === "object" ? Object.values(value).flatMap(numbersIn) : [];
}
