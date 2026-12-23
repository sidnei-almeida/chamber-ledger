import { tool } from "ai";
import { z } from "zod";
import { STATES, type Overview } from "@/lib/data";
import { currentOverview } from "../published";
import {
  compileExpenses, compileSpending, expensesForm, expensesInput, isSeries, peopleOnly, problem, readable, resolve, rowLimit, run,
  SERIES_CAP, spendingForm, spendingInput, yearMonth, type Compiled, type ExpensesInput, type Resolved, type Row, type SpendingInput,
} from "./query";

export type Result = {
  kind: "spending" | "expenses";
  measure: NonNullable<SpendingInput["measure"]>;
  groups: string[];
  rows: Row[];
  /** The sum of every group, including those left out of a ranking. */
  overall?: number;
  /** Whether each row includes months that are still receiving invoices. */
  partial: boolean[];
  sql: string;
};
export type Lang = "pt" | "en";
type Output = { error: string } | { notes: string[]; result: Result };

/** Whether a row reaches past the last complete month. */
function isPartial(row: Row, input: ExpensesInput | SpendingInput, lastComplete: number): boolean {
  const to = yearMonth(input.to, true)!;
  const months = input.months?.length ? input.months : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const years = row.year == null ? [Math.floor(to / 100), Math.floor(to / 100) - 1] : [Number(row.year)];
  const from = yearMonth(input.from, false)!;
  return years.some((y) => (row.month == null ? months : [Number(row.month)]).some((m) => {
    const at = y * 100 + m;
    return at > lastComplete && at >= from && at <= to;
  }));
}

export async function answer(
  input: ExpensesInput | SpendingInput,
  needsDetail: boolean,
  compile: (resolved: Resolved) => Compiled,
  shape: Pick<Result, "kind" | "measure" | "groups">,
): Promise<Output> {
  const invalid = problem(input, needsDetail);
  if (invalid) return { error: invalid };
  const resolved = await resolve(input);
  if ("error" in resolved) return resolved;

  const query = compile(resolved);
  let rows = await run(query);
  const series = shape.kind === "spending" && isSeries(input as SpendingInput);
  if (series && rows.length > SERIES_CAP) return { error: "Too many rows. Group by one thing only, or shorten the period." };
  // A sum over nothing is still one row.
  if (shape.kind === "spending" && !shape.groups.length && !rows[0]?.value) rows = [];

  const overall = rows[0]?.overall == null ? undefined : Number(rows[0].overall);
  rows = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "overall")));

  const [year, month] = (await currentOverview()).lastComplete;
  const partial = rows.map((row) => isPartial(row, input, year * 100 + month));
  const notes: string[] = [];
  if (shape.measure === "average_per_deputy_month") notes.push("Values are per deputy per month. Say so.");
  if (resolved.label) notes.push(`Deputy: ${resolved.label}`);
  if (!rows.length) notes.push("No expenses match. This is not the same as knowing that the amount is zero: a name may be spelled differently.");
  if (partial.some(Boolean)) notes.push(`Incomplete: months after ${month}/${year} are still receiving invoices. Do not describe them as a fall.`);
  if (input.parties?.length || shape.groups.includes("party")) notes.push("Party is each deputy's latest one, not the party at the time of the expense.");
  if (!peopleOnly(input) && !needsDetail) notes.push("Includes party leaderships.");
  if (!series && shape.groups.length && rows.length === rowLimit(input as SpendingInput)) notes.push(`Only the first ${rows.length}; there may be more.`);
  return { notes, result: { ...shape, rows, overall, partial, sql: readable(query) } };
}

/** The model gets amounts already written in the reader's notation; the SQL and the links are for the page. */
export function forModel(output: Output, lang: Lang): string {
  if ("error" in output) return `Error: ${output.error}`;
  const { rows, measure } = output.result;
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const money = (value: number) => {
    const sign = lang === "pt" ? "R$ " : "R$";
    const full = sign + number.format(value);
    const [size, word] = Math.abs(value) >= 999_950 ? [1e6, lang === "pt" ? "milhões" : "million"] : [1e3, lang === "pt" ? "mil" : "thousand"];
    // A short form for the sentence; long lists do without it to save tokens.
    return Math.abs(value) < 10_000 || rows.length > 30 ? full : `${full} (${sign}${(value / size).toLocaleString(locale, { maximumFractionDigits: 1 })} ${word})`;
  };
  const columns = Object.keys(rows[0] ?? {}).filter((key) => key !== "invoice");
  const cell = (row: Row, key: string) =>
    // With only the code, a model once called RR Rondônia.
    key === "state" && row.state ? `${STATES[row.state] ?? ""} (${row.state})`
    : key !== "value" ? (row[key] ?? "not stated") : measure === "entries" ? number.format(Number(row.value)) : money(Number(row.value));
  const { overall } = output.result;
  const total = overall === undefined ? [] : [`Overall, all groups together: ${measure === "entries" ? number.format(overall) : money(overall)}`];
  return [...output.notes.map((note) => `Note: ${note}`), ...total, columns.join(" | "), ...rows.map((row) => columns.map((key) => cell(row, key)).join(" | "))].join("\n");
}

async function checked<T>(schema: z.ZodType<T>, form: unknown, then: (input: T) => Promise<Output>): Promise<Output> {
  const parsed = schema.safeParse(form);
  return parsed.success ? then(parsed.data) : { error: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
}

export const createTools = (lang: Lang, overview: Overview) => {
  const toModelOutput = ({ output }: { output: unknown }) => ({ type: "text" as const, value: forModel(output as Output, lang) });
  return {
    query_spending: tool({
      description: "Totals, averages, counts and rankings of deputies' expenses, from 2009 to today.",
      inputSchema: spendingForm,
      execute: (form) => checked(spendingInput, form, (input) => answer(
        input,
        Boolean(input.supplier) || Boolean(input.group_by?.includes("supplier")),
        (resolved) => compileSpending(input, resolved),
        { kind: "spending", measure: input.measure ?? "total", groups: [...new Set(input.group_by ?? [])].slice(0, 2) },
      )),
      toModelOutput,
    }),
    list_expenses: tool({
      description: "The largest single invoices (maiores despesas individuais), with deputy, supplier and date, for any period since 2023. Not for who spent or received most in total: use query_spending for that.",
      inputSchema: expensesForm,
      execute: (form) => checked(expensesInput, form, (input) =>
        answer(input, true, (resolved) => compileExpenses(input, resolved), { kind: "expenses", measure: "total", groups: [] })),
      toModelOutput,
    }),
    get_analysis: tool({
      description: "Results already worked out by this project. forecast: next months. ceiling: spending limit and its use. elections: why spending falls before elections. pandemic: effect in 2020.",
      inputSchema: z.object({ topic: z.enum(["forecast", "ceiling", "elections", "pandemic"]) }),
      execute: ({ topic }) => ({
        forecast: {
          months: overview.forecast,
          fields: "v: forecast in reais, lo and hi: 80% range, received: invoices so far",
          average_error_percent: overview.accuracy.map((a) => ({ months_ahead: a.horizon, model: a.model, repeating_last_month: a.naive })),
        },
        ceiling: {
          percent_of_yearly_ceiling_used: overview.ceiling.years.slice(-6),
          rule: "Each state has a monthly limit. Unspent money adds up during the year and is lost on 31 December.",
        },
        elections: {
          change_percent_july_september_against_march_may: overview.ceiling.elections,
          rule: "Candidates cannot use the allowance for publicity in the 120 days before an election.",
        },
        pandemic: {
          march_to_december_2020_against_expected: { reais: overview.pandemic.gap, percent: overview.pandemic.gapPercent },
          same_method_in_ordinary_years_percent: overview.pandemic.ordinary,
        },
      })[topic],
    }),
  };
};
