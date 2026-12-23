import type { Deputy, Overview } from "./data";

/** The order is the one of the menu, and of `others` in each deputy. The first is the default. */
export const INDEXES = ["ipca", "inpc", "fipe", "fgv", "igpm", "m2"] as const;
export type Index = (typeof INDEXES)[number];
export const isIndex = (key: string | null): key is Index => INDEXES.includes(key as Index);

export const INDEX_NAMES: Record<Index, string> = { ipca: "IPCA", inpc: "INPC", fipe: "IPC-Fipe", fgv: "IPC-Br", igpm: "IGP-M", m2: "M2" };
type Text = [string, string];
/** What each one measures, in Portuguese and English. */
export const INDEX_TEXTS: Record<Index, { title: Text; source: Text; text: Text }> = {
  ipca: {
    title: ["Índice Nacional de Preços ao Consumidor Amplo", "Broad National Consumer Price Index"], source: ["IBGE", "IBGE"],
    text: ["É a inflação oficial do país: o custo de vida das famílias com renda de 1 a 40 salários mínimos.", "The country's official inflation: the cost of living of families earning 1 to 40 minimum wages."],
  },
  inpc: {
    title: ["Índice Nacional de Preços ao Consumidor", "National Consumer Price Index"], source: ["IBGE", "IBGE"],
    text: ["A mesma pesquisa do IPCA, só com famílias que ganham de 1 a 5 salários mínimos.", "The same survey as IPCA, only for families earning 1 to 5 minimum wages."],
  },
  fipe: {
    title: ["Índice de Preços ao Consumidor da Fipe", "Fipe's Consumer Price Index"], source: ["Fipe", "Fipe"],
    text: ["Mede o custo de vida na cidade de São Paulo.", "Measures the cost of living in the city of São Paulo."],
  },
  fgv: {
    title: ["Índice de Preços ao Consumidor – Brasil", "Consumer Price Index – Brazil"], source: ["FGV", "FGV"],
    text: ["Mede o custo de vida em grandes capitais.", "Measures the cost of living in large state capitals."],
  },
  igpm: {
    title: ["Índice Geral de Preços – Mercado", "General Market Price Index"], source: ["FGV", "FGV"],
    text: ["Dá mais peso aos preços no atacado e por isso reage ao dólar. É usado para reajustar aluguéis.", "Gives more weight to wholesale prices, so it follows the dollar. It is used to adjust rents."],
  },
  m2: {
    title: ["A quantidade de dinheiro no país", "The amount of money in the country"], source: ["Banco Central", "Central Bank"],
    text: ["Não mede preços, e sim quanto existe em notas, contas e aplicações nos bancos. Também sobe quando a economia cresce.", "Not a measure of prices, but of what exists in cash, accounts and bank deposits. It also rises when the economy grows."],
  },
};

/** The files count months from January 2009. */
const at = (year: number, month: number) => (year - 2009) * 12 + month - 1;
const factorsOf = (data: Overview, index: Index) => data.prices.find((p) => p.key === index)!.factors;

/** What brings an amount from a month, counted as year × 12 + month − 1, to today's money. */
export function toToday(data: Overview, index: Index) {
  const factors = factorsOf(data, index);
  return (month: number) => factors[month - 2009 * 12] ?? 1;
}

/** What R$ 100 from January of `year` were worth in each month since, up to the last published one. */
export function growthOf(data: Overview, index: Index, year: number) {
  const factors = factorsOf(data, index), first = at(year, 1);
  // Months without a published value repeat the last one, which is 1.
  return factors.slice(first, factors.indexOf(1) + 1).map((factor) => (100 * factors[first]) / factor);
}

/** The files come adjusted by the default index. This recalculates what is in today's money by another one. */
export function adjustOverview(data: Overview, index: Index): Overview {
  if (index === INDEXES[0]) return data;
  const factors = factorsOf(data, index), end = at(...data.lastComplete);
  const real = (key: string, i: number) => (data.spending[key]?.[i] ?? 0) * factors[i];
  return {
    ...data,
    monthly: data.monthly.map((p) => ({ ...p, r: p.v * factors[at(p.y, p.m)] })),
    categories: data.categories.map((c) => ({
      ...c,
      years: Object.fromEntries(Object.entries(c.years).map(([year, [nominal]]) => {
        let total = 0;
        for (let i = at(Number(year), 1); i <= Math.min(at(Number(year), 12), factors.length - 1); i++) total += real(c.key, i);
        return [year, [nominal, total]];
      })),
    })),
    terms: Object.fromEntries(Object.entries(data.terms).map(([first, categories]) => [
      first,
      Object.fromEntries(Object.keys(categories).map((key) => [
        key, Array.from({ length: 48 }, (_, i) => { const month = at(Number(first), 1) + i; return month <= end ? real(key, month) : 0; }),
      ])),
    ])),
    deputies: Object.fromEntries(Object.entries(data.deputies).map(([year, list]) => [year, adjustDeputies(list, index)])),
  };
}

export const adjustDeputies = (list: Deputy[], index: Index): Deputy[] =>
  index === INDEXES[0] ? list : list.map((d) => ({ ...d, ar: d.others[INDEXES.indexOf(index) - 1] }));
