import { neon } from "@neondatabase/serverless";
import { z } from "zod";
import { STATES } from "@/lib/data";

/**
 * The agent never writes SQL. It fills in this form, and `compile` turns it into a
 * parameterised query, so a question can only read what the form allows.
 */
const CATEGORY_NAMES = {
  publicity: ["DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR"],
  air_tickets: ["PASSAGEM AÉREA - SIGEPA", "PASSAGEM AÉREA - RPA", "PASSAGEM AÉREA - REEMBOLSO", "PASSAGEM AÉREA - MISSÃO OFICIAL"],
  vehicle_rental: ["LOCAÇÃO OU FRETAMENTO DE VEÍCULOS AUTOMOTORES", "LOCAÇÃO DE VEÍCULOS AUTOMOTORES OU FRETAMENTO DE EMBARCAÇÕES"],
  local_office: ["MANUTENÇÃO DE ESCRITÓRIO DE APOIO À ATIVIDADE PARLAMENTAR"],
  fuel: ["COMBUSTÍVEIS E LUBRIFICANTES"],
  hotels: ["HOSPEDAGEM ,EXCETO DO PARLAMENTAR NO DISTRITO FEDERAL"],
  phone: ["TELEFONIA"],
  aircraft_charter: ["LOCAÇÃO OU FRETAMENTO DE AERONAVES"],
  security: ["SERVIÇO DE SEGURANÇA PRESTADO POR EMPRESA ESPECIALIZADA"],
  meals: ["FORNECIMENTO DE ALIMENTAÇÃO DO PARLAMENTAR"],
  consulting: ["CONSULTORIAS, PESQUISAS E TRABALHOS TÉCNICOS"],
  postage: ["SERVIÇOS POSTAIS"],
  taxi_tolls_parking: ["SERVIÇO DE TÁXI, PEDÁGIO E ESTACIONAMENTO"],
  housing_supplement: ["COMPLEMENTAÇÃO DO AUXÍLIO-MORADIA"],
  other: [],
} as const;
type Category = keyof typeof CATEGORY_NAMES;

const DIMENSIONS = ["year", "month", "state", "party", "category", "deputy", "supplier"] as const;
type Dimension = (typeof DIMENSIONS)[number];
export const FIRST_DETAIL_YEAR = 2023;

// Groq refuses a call that does not fit the form, without giving the model a second chance.
// So the form is loose (`spendingForm`, `expensesForm`) and the strict check happens here,
// where a mistake becomes a message that the model can act on.
const looseList = (about: string) => z.union([z.array(z.union([z.string(), z.number()])), z.string()]).nullish().describe(about);
const toList = (value: unknown) => {
  if (typeof value !== "string") return value;
  return value.split(/[,;]/).map((item) => item.replace(/[[\]"'\s]+/g, " ").trim()).filter(Boolean);
};
const list = <T extends z.ZodType>(item: T) => z.preprocess(toList, z.array(item).nullish());
const looseNumber = (about: string) => z.union([z.number(), z.string()]).nullish().describe(about);
const number = z.preprocess((value) => (typeof value === "string" ? (value.trim() ? Number(value) : null) : value), z.number().int().nullish());

const MEASURES = ["total", "average_per_deputy_month", "entries"] as const;
const CATEGORIES = Object.keys(CATEGORY_NAMES) as [Category, ...Category[]];
const blank = (value: unknown) => (typeof value === "string" && !value.trim() ? null : value);

const formFilters = {
  from: z.string().describe("First month, YYYY-MM"),
  to: z.string().describe("Last month, YYYY-MM, inclusive"),
  months: looseList("Keep only these calendar months (1-12) of every year, to compare the same months across years"),
  states: looseList("Two-letter codes, e.g. SP"),
  parties: looseList("Acronyms, e.g. PT, PL, UNIÃO"),
  categories: looseList(`Any of: ${CATEGORIES.join(", ")}`),
  deputy: z.string().nullish().describe("Name or part of the name of one deputy"),
  deputy_id: looseNumber("Only to choose between deputies with the same name"),
  supplier: z.string().nullish().describe(`Part of a supplier's name; data from ${FIRST_DETAIL_YEAR} only`),
};
export const spendingForm = z.object({
  ...formFilters,
  measure: z.string().nullish().describe("total (default): sum in reais. average_per_deputy_month: fair way to compare states or parties. entries: number of expenses"),
  group_by: looseList(`One or two of: ${DIMENSIONS.join(", ")}. Leave out for one overall number`),
  order: z.string().nullish().describe("highest (default) or lowest. Results by year or month are always in time order"),
  limit: looseNumber("Rows wanted in a ranking. Default 10"),
});
export const expensesForm = z.object({ ...formFilters, limit: looseNumber("Default 5, at most 10") });

const filters = {
  from: z.string(),
  to: z.string(),
  months: list(z.coerce.number().int()),
  states: list(z.string()),
  parties: list(z.string()),
  categories: list(z.enum(CATEGORIES)),
  deputy: z.preprocess(blank, z.string().nullish()),
  deputy_id: number,
  supplier: z.preprocess(blank, z.string().nullish()),
};
export const spendingInput = z.object({
  ...filters,
  measure: z.preprocess(blank, z.enum(MEASURES).nullish()),
  group_by: list(z.enum(DIMENSIONS)),
  order: z.preprocess(blank, z.enum(["highest", "lowest"]).nullish()),
  limit: number,
});
export const expensesInput = z.object({ ...filters, limit: number });

export type ExpensesInput = {
  from: string; to: string; months?: number[] | null; states?: string[] | null; parties?: string[] | null;
  categories?: Category[] | null; deputy?: string | null; deputy_id?: number | null; supplier?: string | null; limit?: number | null;
};
export type SpendingInput = ExpensesInput & {
  measure?: (typeof MEASURES)[number] | null; group_by?: Dimension[] | null; order?: "highest" | "lowest" | null;
};
type Filters = Omit<ExpensesInput, "limit">;

/** What the names in the form turned out to mean in the database. */
export type Resolved = { deputyIds?: number[]; parties?: string[] };
export type Row = Record<string, string | number | null>;
export type Compiled = { text: string; values: unknown[] };

/** A month as one number, e.g. 202409. A bare year means its first or last month. */
export function yearMonth(text: string, end: boolean): number | null {
  const match = text.trim().match(/^(\d{4})(?:-(\d{1,2}))?$/);
  if (!match) return null;
  const month = match[2] ? Number(match[2]) : end ? 12 : 1;
  return month >= 1 && month <= 12 ? Number(match[1]) * 100 + month : null;
}

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;
const CATEGORY_LABEL = `case ${Object.entries(CATEGORY_NAMES)
  .filter(([, names]) => names.length)
  .map(([key, names]) => `when s.category in (${names.map(quoted).join(", ")}) then '${key}'`)
  .join(" ")} else 'other' end`;

export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const PLAIN_SUPPLIER = "translate(lower(s.supplier), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')";

// One company appears under many spellings, so its CNPJ root identifies it. Numbers made of
// zeros are placeholders that unrelated suppliers share.
const COMPANY = "case when s.supplier_cnpj is null or s.supplier_cnpj like '000000000000%' then s.supplier else left(s.supplier_cnpj, 8) end";
const DEPUTY = "d.name || case when d.is_person then ' (' || coalesce(d.party, '?') || '-' || coalesce(d.state, '?') || ')' else '' end";

const COLUMNS: Record<Dimension, { select: string; group: string }> = {
  year: { select: "s.year", group: "s.year" },
  month: { select: "s.month", group: "s.month" },
  state: { select: "d.state", group: "d.state" },
  // Some old records carry asterisks after the acronym.
  party: { select: "rtrim(d.party, '*')", group: "rtrim(d.party, '*')" },
  category: { select: CATEGORY_LABEL, group: CATEGORY_LABEL },
  deputy: { select: `max(${DEPUTY})`, group: "d.id" },
  supplier: { select: "mode() within group (order by s.supplier)", group: COMPANY },
};

const groupsOf = (input: SpendingInput) => [...new Set(input.group_by ?? [])].slice(0, 2);
const isTime = (group: Dimension) => group === "year" || group === "month";
export const SERIES_CAP = 300;

/** A result over time is never cut: a missing month would look like a month without expenses. */
export const isSeries = (input: SpendingInput) => groupsOf(input).some(isTime);
/** Rankings keep some context around the first place. */
export const rowLimit = (input: SpendingInput) =>
  isSeries(input) ? SERIES_CAP + 1 : Math.min(27, Math.max(5, input.limit ?? 10));

/** Party leaderships also spend. They have no state or party, so they only count in Chamber-wide figures. */
export const peopleOnly = (input: Filters | SpendingInput) =>
  Boolean(input.states?.length || input.parties?.length || input.deputy || input.deputy_id) ||
  ("measure" in input && input.measure === "average_per_deputy_month") ||
  ("group_by" in input && (input.group_by ?? []).some((g) => g === "state" || g === "party" || g === "deputy"));

/** `who` selects the period and the deputies, `what` the expenses. Both share one list of values. */
function where(input: Filters | SpendingInput, resolved: Resolved) {
  const values: unknown[] = [];
  const bind = (value: unknown) => `$${values.push(value)}`;
  const who = [
    `s.year * 100 + s.month between ${bind(yearMonth(input.from, false))} and ${bind(yearMonth(input.to, true))}`,
    ...(peopleOnly(input) ? ["d.is_person"] : []),
    ...(input.months?.length ? [`s.month = any(${bind(input.months)})`] : []),
    ...(input.states?.length ? [`d.state = any(${bind(input.states.map((s) => s.toUpperCase()))})`] : []),
    ...(resolved.parties ? [`d.party = any(${bind(resolved.parties)})`] : []),
    ...(resolved.deputyIds ? [`d.id = any(${bind(resolved.deputyIds)})`] : []),
  ];
  const what: string[] = [];
  if (input.categories?.length) {
    const named = input.categories.filter((c) => c !== "other").flatMap((c) => CATEGORY_NAMES[c]);
    const conditions = [`s.category = any(${bind(named)})`];
    if (input.categories.includes("other")) conditions.push(`s.category <> all(${bind(Object.values(CATEGORY_NAMES).flat())})`);
    what.push(`(${conditions.join(" or ")})`);
  }
  if (input.supplier) {
    // Every spelling of a company counts once a fair share of its invoices carries the name.
    const pattern = bind(`%${plain(input.supplier).replace(/[\\%_]/g, "\\$&")}%`);
    what.push(`${COMPANY} in (
    select ${COMPANY} from expenses s group by 1
    having count(*) filter (where ${PLAIN_SUPPLIER} like ${pattern}) >= 0.1 * count(*)
      and count(*) filter (where ${PLAIN_SUPPLIER} like ${pattern}) > 0)`);
  }
  return { who, what, values };
}

export function compileSpending(input: SpendingInput, resolved: Resolved): Compiled {
  const groups = groupsOf(input);
  const single = Boolean(input.supplier) || groups.includes("supplier");
  const { who, what, values } = where(input, resolved);
  const measure = input.measure ?? "total";
  const from = (table: string) => `from ${table} s join deputies d on d.id = s.deputy_id`;
  const table = single ? "expenses" : "monthly_spending";
  const keys = groups.map((g) => COLUMNS[g].group);
  const sums = { total: "sum(s.amount)", average_per_deputy_month: "sum(s.amount)", entries: single ? "count(*)" : "sum(s.entries)" };
  const time = groups.flatMap((g, i) => (isTime(g) ? [i + 1] : [])).sort((a) => (groups[a - 1] === "year" ? -1 : 1));
  const tail = groups.length
    ? [`order by ${[...time, `value ${input.order === "lowest" ? "asc" : "desc"}`].join(", ")}`, `limit ${rowLimit(input)}`]
    : [];

  if (measure !== "average_per_deputy_month") {
    return {
      text: [
        `select ${[...groups.map((g) => `${COLUMNS[g].select} as ${g}`), `round(${sums[measure]})::float8 as value`, ...(groups.length ? [`round(sum(${sums[measure]}) over ())::float8 as overall`] : [])].join(", ")}`,
        from(table),
        `where ${[...who, ...what].join("\n  and ")}`,
        ...(groups.length ? [`group by ${keys.join(", ")}`] : []),
        ...tail,
      ].join("\n"),
      values,
    };
  }

  // Deputies who spent nothing on a category still count in its average, so the months
  // they were active are counted apart, without the filters on the expenses.
  const common = groups.filter((g) => g !== "category" && g !== "supplier");
  const on = common.map((g) => `active.k_${g} is not distinct from spent.k_${g}`).join(" and ") || "true";
  return {
    text: [
      "with spent as (",
      `  select ${[...groups.map((g) => `${COLUMNS[g].select} as ${g}`), ...common.map((g) => `${COLUMNS[g].group} as k_${g}`), "sum(s.amount) as amount"].join(", ")}`,
      `  ${from(table)}`,
      `  where ${[...who, ...what].join("\n    and ")}`,
      ...(groups.length ? [`  group by ${keys.join(", ")}`] : []),
      "), active as (",
      `  select ${[...common.map((g) => `${COLUMNS[g].group} as k_${g}`), "count(distinct (s.deputy_id, s.year, s.month)) as months"].join(", ")}`,
      `  ${from("monthly_spending")}`,
      `  where ${who.join("\n    and ")}`,
      ...(common.length ? [`  group by ${common.map((g) => COLUMNS[g].group).join(", ")}`] : []),
      ")",
      `select ${[...groups.map((g) => `spent.${g}`), "round(spent.amount / active.months)::float8 as value"].join(", ")}`,
      `from spent join active on ${on}`,
      ...tail,
    ].join("\n"),
    values,
  };
}

export function compileExpenses(input: ExpensesInput, resolved: Resolved): Compiled {
  const { who, what, values } = where(input, resolved);
  return {
    text: [
      `select ${DEPUTY} as deputy, s.supplier, ${CATEGORY_LABEL} as category,`,
      "  s.issued_on::text as date, s.amount::float8 as value, s.document_url as invoice",
      "from expenses s join deputies d on d.id = s.deputy_id",
      `where ${[...who, ...what].join("\n  and ")}`,
      "order by s.amount desc",
      `limit ${Math.min(10, Math.max(1, input.limit ?? 5))}`,
    ].join("\n"),
    values,
  };
}

/** The query with its values written in, ready to paste into a SQL client. */
export function readable({ text, values }: Compiled): string {
  const literal = (value: unknown): string =>
    Array.isArray(value)
      ? `array[${value.map(literal).join(", ")}]${typeof value[0] === "number" ? "::int[]" : "::text[]"}`
      : typeof value === "string" ? quoted(value) : String(value);
  return text.replace(/\$(\d+)/g, (_, index) => literal(values[Number(index) - 1]));
}

/** Runs in a read-only transaction with a time limit. */
export async function run({ text, values }: Compiled): Promise<Row[]> {
  const sql = neon(process.env.NEON_URL!);
  const [, rows] = await sql.transaction([sql`set local statement_timeout = '8s'`, sql.query(text, values)], { readOnly: true });
  return rows as Row[];
}

const PARTY_NAMES: Record<string, string> = {
  "uniao brasil": "UNIÃO", podemos: "PODE", progressistas: "PP", "partido dos trabalhadores": "PT",
  "partido liberal": "PL", "pc do b": "PCdoB", "sem partido": "S.PART.",
};

/** Turns names into ids and stored spellings, or explains what is wrong with them. */
export async function resolve(input: Filters): Promise<{ error: string } | (Resolved & { label?: string })> {
  const resolved: Resolved & { label?: string } = {};
  if (input.parties?.length) {
    const stored = (await run({ text: "select distinct party from deputies where party is not null", values: [] })).map((r) => String(r.party));
    const key = (party: string) => plain(party).replace(/\*+$/, "");
    const found = input.parties.map((p) => stored.filter((s) => key(s) === key(PARTY_NAMES[plain(p)] ?? p)));
    const unknown = input.parties.filter((_, i) => !found[i].length);
    if (unknown.length) return { error: `Unknown parties: ${unknown.join(", ")}. Known: ${stored.sort().join(", ")}.` };
    resolved.parties = found.flat();
  }
  if (input.deputy || input.deputy_id) {
    const rows = await run({
      text: `select d.id, d.name, d.party, d.state, min(s.year * 100 + s.month) as first, max(s.year * 100 + s.month) as last
from deputies d join monthly_spending s on s.deputy_id = d.id
where d.is_person and s.year * 100 + s.month between $1 and $2
group by d.id`,
      values: [yearMonth(input.from, false), yearMonth(input.to, true)],
    });
    const states = input.states?.map((s) => s.toUpperCase());
    const wanted = plain(input.deputy ?? "");
    const matches = rows.filter((r) =>
      (input.deputy_id ? Number(r.id) === input.deputy_id : plain(String(r.name)).includes(wanted)) &&
      (!states?.length || states.includes(String(r.state))) &&
      (!resolved.parties || resolved.parties.includes(String(r.party))));
    const exact = matches.filter((r) => plain(String(r.name)) === wanted);
    const found = exact.length ? exact : matches;
    if (!found.length) return { error: `No deputy called "${input.deputy ?? input.deputy_id}" has expenses in this period.` };
    if (found.length > 1) {
      const month = (value: unknown) => String(value).replace(/(\d{4})(\d{2})/, "$1-$2");
      const list = found.slice(0, 8).map((r) => `${r.name} (${r.party}-${r.state}, ${month(r.first)} to ${month(r.last)}, deputy_id ${r.id})`);
      return { error: `Several deputies match: ${list.join("; ")}. Ask the reader which one, without showing ids, or use deputy_id if the reader already said.` };
    }
    resolved.deputyIds = [Number(found[0].id)];
    resolved.label = `${found[0].name} (${found[0].party}-${found[0].state})`;
  }
  return resolved;
}

/** Problems in the form that the model can fix by itself or should explain to the reader. */
export function problem(input: Filters, needsDetail: boolean): string | null {
  const from = yearMonth(input.from, false);
  const to = yearMonth(input.to, true);
  if (!from || !to) return "from and to must be months such as 2024-01.";
  if (from > to) return "from is after to.";
  const thisYear = new Date().getFullYear();
  if (to < 200901 || from > thisYear * 100 + 12) return `The data covers 2009 to ${thisYear}.`;
  if (needsDetail && from < FIRST_DETAIL_YEAR * 100) {
    return `Suppliers and single expenses are only available from ${FIRST_DETAIL_YEAR}. Tell the reader; only query from ${FIRST_DETAIL_YEAR}-01 if that still helps.`;
  }
  if (input.months?.some((m) => m < 1 || m > 12)) return "months must be between 1 and 12.";
  const unknown = input.states?.filter((s) => !STATES[s.toUpperCase()]);
  if (unknown?.length) return `Unknown state codes: ${unknown.join(", ")}.`;
  return null;
}
