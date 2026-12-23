export type Month = { y: number; m: number; v: number; r: number };
export type Forecast = { y: number; m: number; v: number; lo: number; hi: number; received: number };
export type Accuracy = {
  horizon: number;
  naive: number;
  model: number;
  years: { year: number; naive: number; model: number }[];
};
/** 2020 as it happened, against what the model expected in February. */
export type Pandemic = {
  year: number;
  months: { m: number; v: number; expected: number | null }[];
  gap: number;
  gapPercent: number;
  ordinary: [number, number];
};
export type Category = { key: string; pt: string; en: string; years: Record<string, [number, number]> };
/** `v`/`r`: year total, nominal/real. `a`/`ar`: average month. `others`: `ar` by the other indexes. `m`: months counted in the average. */
export type Deputy = {
  id: number; rid: number; n: string; p: string | null; uf: string | null;
  v: number; r: number; a: number; ar: number; others: number[]; m: number;
};
export type StateMedians = Record<string, (number | null)[]>;
export type YearDetail = { deputies: Deputy[]; stateMedians: StateMedians };
export type Overview = {
  generated: string;
  lastComplete: [number, number];
  rows: number;
  monthly: Month[];
  forecast: Forecast[];
  accuracy: Accuracy[];
  pandemic: Pandemic;
  /** Shares in percent of the yearly ceiling, and percent changes before general elections. */
  ceiling: {
    years: { y: number; median: number; low: number; high: number; above90: number }[];
    elections: { y: number; publicity: number; rest: number }[];
  };
  categories: Category[];
  /** By first year of the term and category: spending in each month, at today's prices. */
  terms: Record<string, Record<string, number[]>>;
  /** Multipliers that bring each month since January 2009 to today's money, by index. */
  prices: { key: string; factors: number[] }[];
  /** By category: spending in each month since January 2009, at the prices of the time. */
  spending: Record<string, number[]>;
  /** The latest two years. The others are in `years/<year>.json`. */
  deputies: Record<string, Deputy[]>;
  stateMedians: Record<string, StateMedians>;
  linked: Record<string, number>;
};
export type DeputyYear = {
  months: number[];
  cats: Record<string, number>;
  suppliers: [string | null, number, number][];
  top: { d: string | null; c: string; s: string | null; v: number; u: string | null }[];
};

/** Federal travel and cards, from `pipeline.executive`. Months are counted from `first`, at the prices of the time. */
export type Executive = {
  /** The day the portal wrote the files. */
  updated: string;
  first: [number, number];
  lastComplete: [number, number];
  travel: number[];
  trips: number[];
  forecast: Forecast[];
  accuracy: { horizon: number; naive: number; model: number }[];
  /** What `travel` leaves out: long trips, the armed forces and the foreign service. */
  leftOut: number[];
  /** `without`, in Portuguese and English, is the part of the ministry that is in `leftOut`. */
  ministries: { pt: string; en: string; without?: [string, string]; values: number[] }[];
  /** Each trip entry: month counted from `first`, amount and number of trips. */
  ministers: { n: string; pt: string; en: string; trips: [number, number, number][] }[];
  /** A month that was not published is null. */
  cards: { first: [number, number] } & Record<"secret" | "officeSecret" | "office" | "abin" | "security" | "vice" | "other", (number | null)[]>;
};
export const monthOf = ([year, month]: [number, number]) => year * 12 + month - 1;
/** Who held the presidency from each month on. Temer took over on 12 May 2016. */
const GOVERNMENTS: [string, number][] = [
  ["Dilma 1", monthOf([2011, 1])], ["Dilma 2", monthOf([2015, 1])], ["Temer", monthOf([2016, 5])], ["Bolsonaro", monthOf([2019, 1])], ["Lula 3", monthOf([2023, 1])],
];
export type Government = { name: string; from: number; to: number };
/** The presidencies between two months, both included. Terms that are not in the list yet go by their years. */
export function governmentsIn(first: number, last: number): Government[] {
  const all = [...GOVERNMENTS];
  for (let year = 2027; monthOf([year, 1]) <= last; year += 4) all.push([presidentOf(year), monthOf([year, 1])]);
  return all.map(([name, from], i) => ({ name, from: Math.max(first, from), to: Math.min(last, (all[i + 1]?.[1] ?? Infinity) - 1) })).filter((g) => g.from <= g.to);
}

/** The newest year with deputy detail. In the first months of a year it is still the one before. */
export const newestOf = (data: Overview) => Math.max(...Object.keys(data.deputies).map(Number));
/** Years with deputy detail, oldest first. */
export const yearsOf = (data: Overview) => Array.from({ length: newestOf(data) - 2009 }, (_, i) => 2010 + i);
/** Who was president, by the first year of the term. */
const PRESIDENTS: Record<number, string> = { 2007: "Lula 2", 2011: "Dilma 1", 2015: "Dilma/Temer", 2019: "Bolsonaro", 2023: "Lula 3", 2027: "Lula 4" };
/** A term that is not in the list yet goes by its years. */
export const presidentOf = (first: number) => PRESIDENTS[first] ?? `${first}–${first + 3}`;
export const termOf = (year: number) => year - ((year - 2011 + 4) % 4);
/** Averages over fewer months than this say little about a deputy. */
export const MIN_MONTHS = 3;
export const isElectionYear = (year: number) => year % 4 === 2;

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const STATES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul",
  MT: "Mato Grosso", PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí", PR: "Paraná",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul",
  SC: "Santa Catarina", SE: "Sergipe", SP: "São Paulo", TO: "Tocantins",
};
