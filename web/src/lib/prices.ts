import type { Deputy, Overview } from "./data";

/** The order is the one of the menu, and of `others` in each deputy. The first is the default. */
export const INDEXES = ["ipca", "inpc", "fipe", "fgv", "igpm", "m2"] as const;
export type Index = (typeof INDEXES)[number];
export const isIndex = (key: string | null): key is Index => INDEXES.includes(key as Index);

export const INDEX_NAMES: Record<Index, string> = { ipca: "IPCA", inpc: "INPC", fipe: "IPC-Fipe", fgv: "IPC-Br", igpm: "IGP-M", m2: "M2" };
/** What each one measures, in Portuguese and English. */
export const INDEX_TEXTS: Record<Index, [string, string]> = {
  ipca: ["O índice oficial, do IBGE. Custo de vida das famílias com renda de 1 a 40 salários mínimos.", "The official index, by IBGE. Cost of living of families earning 1 to 40 minimum wages."],
  inpc: ["Também do IBGE, só com famílias de 1 a 5 salários mínimos.", "Also by IBGE, only for families earning 1 to 5 minimum wages."],
  fipe: ["Custo de vida na cidade de São Paulo, medido pela Fipe.", "Cost of living in the city of São Paulo, measured by Fipe."],
  fgv: ["Custo de vida em grandes capitais, medido pela FGV.", "Cost of living in large state capitals, measured by FGV."],
  igpm: ["Da FGV, com peso maior no atacado. Reage ao dólar e reajusta aluguéis.", "By FGV, mostly wholesale prices. Follows the dollar and is used in rents."],
  m2: ["Não mede preços, e sim quanto dinheiro existe em notas, contas e aplicações nos bancos. Também sobe quando a economia cresce.", "Not a measure of prices, but of how much money exists in cash, accounts and bank deposits. It also rises when the economy grows."],
};

/** The files count months from January 2009. */
const at = (year: number, month: number) => (year - 2009) * 12 + month - 1;
const factorsOf = (data: Overview, index: Index) => data.prices.find((p) => p.key === index)!.factors;

/** What an amount from January 2010 is worth today. */
export const worthToday = (data: Overview, index: Index, amount: number) => amount * factorsOf(data, index)[at(2010, 1)];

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
