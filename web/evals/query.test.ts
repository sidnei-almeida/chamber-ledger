// Checks the queries against the database. Usage: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { APICallError } from "ai";
import { ask as askAI, AskError, languageOf, outage, waitOf } from "../src/lib/agent";
import { tidyAmounts, unsupported } from "../src/lib/agent/amounts";
import { compileExpenses, compileSpending, readable, run, spendingInput, type ExpensesInput, type SpendingInput } from "../src/lib/agent/query";
import { ready } from "../src/lib/agent/ready";
import { currentOverview } from "../src/lib/published";
import { QUESTIONS, recognise, type QuestionId } from "../src/lib/questions";
import { answer, forModel } from "../src/lib/agent/tools";

const ask = (input: SpendingInput) =>
  answer(input, Boolean(input.supplier) || Boolean(input.group_by?.includes("supplier")), (r) => compileSpending(input, r), {
    kind: "spending", measure: input.measure ?? "total", groups: input.group_by ?? [],
  });
async function rows(input: SpendingInput) {
  const output = await ask(input);
  assert.ok("result" in output, JSON.stringify(output));
  return output.result.rows;
}
async function error(input: SpendingInput) {
  const output = await ask(input);
  assert.ok("error" in output, "expected an error");
  return output.error;
}
const value = async (text: string) => Number((await run({ text, values: [] }))[0].value);

test("a series by year and month keeps every month, in order", async () => {
  const found = await rows({ from: "2023-01", to: "2026-09", group_by: ["month", "year"], categories: ["publicity"], limit: 5 });
  const at = found.map((r) => Number(r.year) * 100 + Number(r.month));
  assert.equal(found.length, 45);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test("a series that is too long is refused, not cut", async () => {
  assert.match(await error({ from: "2009", to: "2025", group_by: ["year", "deputy"] }), /Too many rows/);
});

test("deputies without expenses in a category count in its average", async () => {
  const found = await rows({ from: "2024", to: "2024", measure: "average_per_deputy_month", group_by: ["state"], categories: ["aircraft_charter"] });
  const expected = await value(`select round(sum(amount) filter (where category = 'LOCAÇÃO OU FRETAMENTO DE AERONAVES')
    / count(distinct (deputy_id, month)))::float8 as value
    from monthly_spending join deputies on id = deputy_id where year = 2024 and state = 'PA' and is_person`);
  assert.equal(found[0].state, "AM");
  assert.equal(found.find((r) => r.state === "PA")?.value, expected);
});

test("averages by category share one denominator", async () => {
  const [all] = await rows({ from: "2024", to: "2024", measure: "average_per_deputy_month" });
  const parts = await rows({ from: "2024", to: "2024", measure: "average_per_deputy_month", group_by: ["category"], limit: 27 });
  assert.ok(Math.abs(parts.reduce((sum, r) => sum + Number(r.value), 0) - Number(all.value)) < 15);
});

test("a company is one supplier, whatever its spelling", async () => {
  const found = await rows({ from: "2023", to: "2026", group_by: ["supplier"] });
  const tam = await value("select round(sum(amount))::float8 as value from expenses where left(supplier_cnpj, 8) = '02012862'");
  assert.equal(found[0].value, tam);
  const [latam] = await rows({ from: "2023", to: "2026", supplier: "latam" });
  assert.ok(Number(latam.value) >= tam);
});

test("accents do not change a supplier search", async () => {
  const [a] = await rows({ from: "2023", to: "2026", supplier: "linhas aereas" });
  const [b] = await rows({ from: "2023", to: "2026", supplier: "Linhas Aéreas" });
  assert.equal(a.value, b.value);
});

test("nothing found is said, not shown as zero", async () => {
  const output = await ask({ from: "2024", to: "2024", supplier: "zzz inexistente" });
  assert.ok("result" in output);
  assert.equal(output.result.rows.length, 0);
  assert.match(output.notes.join(), /No expenses match/);
});

test("party names are understood or refused", async () => {
  const [a] = await rows({ from: "2024", to: "2024", parties: ["União Brasil"] });
  const [b] = await rows({ from: "2024", to: "2024", parties: ["UNIAO"] });
  assert.ok(Number(a.value) > 0);
  assert.equal(a.value, b.value);
  assert.match(await error({ from: "2024", to: "2024", parties: ["XYZ"] }), /Unknown parties/);
});

test("a period can cross the end of the year", async () => {
  const [found] = await rows({ from: "2024-10", to: "2025-03" });
  const expected = await value(`select round(sum(amount))::float8 as value from monthly_spending
    where (year = 2024 and month >= 10) or (year = 2025 and month <= 3)`);
  assert.equal(found.value, expected);
});

test("the same months can be compared across years", async () => {
  const found = await rows({ from: "2024", to: "2025", months: [1, 2], group_by: ["year"] });
  assert.equal(found[1].value, await value("select round(sum(amount))::float8 as value from monthly_spending where year = 2025 and month <= 2"));
});

test("deputies with the same name can be told apart", async () => {
  const same = { from: "2023", to: "2023", deputy: "Átila Lira" };
  assert.match(await error(same), /deputy_id 74.*deputy_id 3670|deputy_id 3670.*deputy_id 74/);
  assert.ok(Number((await rows({ ...same, deputy_id: 3670 }))[0].value) > 0);
  assert.ok(Number((await rows({ from: "2023", to: "2023", deputy: "Mariana Carvalho", states: ["MA"] }))[0].value) > 0);
});

test("the Chamber's total includes party leaderships, like the dashboard", async () => {
  const [found] = await rows({ from: "2024", to: "2024" });
  assert.equal(found.value, await value("select round(sum(amount))::float8 as value from monthly_spending where year = 2024"));
});

test("only unfinished periods are marked as partial", async () => {
  const partial = async (input: SpendingInput) => {
    const output = await ask(input);
    assert.ok("result" in output);
    return output.result.partial;
  };
  assert.deepEqual(await partial({ from: "2024", to: "2026", group_by: ["year"] }), [false, false, true]);
  assert.deepEqual(await partial({ from: "2024", to: "2026-09", group_by: ["year"] }), [false, false, false]);
});

test("the query shown gives the same rows as the query that ran", async () => {
  const inputs: SpendingInput[] = [
    { from: "2024", to: "2024", categories: ["hotels", "consulting", "other"], group_by: ["state"], states: ["SP", "BA"] },
    { from: "2024", to: "2024", supplier: "d'or" },
    { from: "2024", to: "2024", measure: "average_per_deputy_month", categories: ["fuel"], group_by: ["party", "category"], months: [1, 2] },
  ];
  for (const input of inputs) {
    const query = compileSpending(input, {});
    assert.deepEqual(await run({ text: readable(query), values: [] }), await run(query));
  }
  const input: ExpensesInput = { from: "2024", to: "2024", supplier: "x' or 1=1 --" };
  assert.deepEqual(await run({ text: readable(compileExpenses(input, {})), values: [] }), []);
});

test("suppliers before 2023 are refused", async () => {
  assert.match(await error({ from: "2018", to: "2018", group_by: ["supplier"] }), /only available from 2023/);
});

test("amounts and language follow the question", async () => {
  const output = await ask({ from: "2024", to: "2024", states: ["SP"] });
  assert.match(forModel(output, "pt"), /R\$ \d+\.\d{3}\.\d{3}/);
  assert.match(forModel(output, "en"), /R\$\d+,\d{3},\d{3}/);
  assert.equal(languageOf("Which party had the highest total spending in 2024?"), "en");
  assert.equal(languageOf("Quais partidos gastam mais por deputado?"), "pt");
  for (const text of ["Top suppliers in 2025", "Compare São Paulo and Bahia in 2024", "List fuel expenses by party in 2024"]) assert.equal(languageOf(text), "en");
  assert.equal(languageOf("Tiririca 2024", "en"), "en");
  assert.equal(languageOf("Gastos do Tiririca", "en"), "pt");
});

test("an amount that is not in the data is caught", () => {
  assert.deepEqual(unsupported("Gastou R$ 492,05 em 2024.", [492050], "pt"), ["R$ 492,05"]);
  assert.deepEqual(unsupported("Gastou R$ 492 mil", [492050], "pt"), []);
  assert.deepEqual(unsupported("Gastou R$\u00a0492.050.", [492050], "pt"), []);
  assert.deepEqual(unsupported("From R$49.7 million to R$101.9 million, up R$52.1 million.", [49749618, 101871227], "en"), []);
  assert.deepEqual(unsupported("It was R$1.2 billion", [1.2e6], "en"), ["R$1.2 billion"]);
});

test("the form accepts what models really send", () => {
  const parsed = spendingInput.parse({ from: "2024", to: "2024", group_by: '["party", "year"]', states: "SP, BA", months: ["1", 2], measure: "", limit: "5", deputy: "" });
  assert.deepEqual(parsed.group_by, ["party", "year"]);
  assert.deepEqual(parsed.states, ["SP", "BA"]);
  assert.deepEqual(parsed.months, [1, 2]);
  assert.equal(parsed.limit, 5);
  assert.equal(parsed.deputy, null);
  assert.equal(spendingInput.safeParse({ from: "2024", to: "2024", group_by: "planet" }).success, false);
});

test("spaces between thousands are read as one amount", () => {
  assert.equal(tidyAmounts("R$ 33 214 277 em dezembro", "pt"), "R$ 33.214.277 em dezembro");
  assert.equal(tidyAmounts("R$ 33 em 2024", "pt"), "R$ 33 em 2024");
});

test("a ranking also says how much everyone spent together", async () => {
  const input: SpendingInput = { from: "2025", to: "2025", parties: ["PODE"], group_by: ["deputy"], limit: 5 };
  const output = await ask(input);
  assert.ok("result" in output);
  const [total] = await rows({ from: "2025", to: "2025", parties: ["PODE"] });
  assert.equal(output.result.overall, total.value);
  assert.equal("overall" in output.result.rows[0], false);
  assert.match(forModel(output, "pt"), /Overall, all groups together: R\$ 15\.\d{3}\.\d{3}/);
});

test("suggested questions are recognised however they are typed, and only them", () => {
  assert.deepEqual(recognise("o que esperar de DEZEMBRO"), { id: "december", lang: "pt" });
  assert.deepEqual(recognise("How accurate is the forecast"), { id: "accuracy", lang: "en" });
  assert.equal(recognise("Quais partidos gastam mais por deputado em 2024?"), undefined);
});

test("every suggested question has a ready answer in both languages", async () => {
  const ids = Object.keys(QUESTIONS) as QuestionId[];
  const answers = await Promise.all(ids.flatMap((id) => [ready(id, "pt"), ready(id, "en")]));
  for (const { answer: text, model } of answers) {
    assert.equal(model, "ready");
    assert.ok(text.length > 30 && !/undefined|NaN|null/.test(text), text);
  }
});

test("only a used-up quota makes the AI wait", () => {
  const failure = (statusCode: number, responseHeaders = {}) => new APICallError({ message: "", url: "", requestBodyValues: {}, statusCode, responseHeaders });
  assert.equal(waitOf(failure(429, { "retry-after": "120" })), 120);
  assert.equal(waitOf(failure(429)), 60);
  assert.equal(waitOf(failure(500)), null);
  assert.equal(waitOf(new Error("timeout")), null);
});

test("when every model is out of quota, the AI rests and is not called again", async (t) => {
  const { AI_OFF, GROQ_API_KEY } = process.env;
  t.after(() => { Object.assign(process.env, { AI_OFF: AI_OFF ?? "", GROQ_API_KEY: GROQ_API_KEY ?? "" }); });
  process.env.AI_OFF = "1";
  assert.equal(outage(), "off");
  Object.assign(process.env, { AI_OFF: "", GROQ_API_KEY: "test" });
  await currentOverview(); // The database is read before the network is faked.
  const calls = t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ error: { message: "limit" } }), { status: 429, headers: { "retry-after": "90", "content-type": "application/json" } }));
  t.mock.method(console, "error", () => {});
  const quota = (error: unknown) => error instanceof AskError && error.outage === "quota";
  assert.equal(outage(), null);
  await assert.rejects(askAI("Quem gastou mais?", []), quota);
  const before = calls.mock.callCount();
  assert.equal(before, 3);
  assert.equal(outage(), "quota");
  await assert.rejects(askAI("Quem gastou mais?", []), quota);
  assert.equal(calls.mock.callCount(), before);
});

test("one busy model among others that failed is not a used-up quota", async (t) => {
  const { AI_OFF, GROQ_API_KEY } = process.env;
  t.after(() => { Object.assign(process.env, { AI_OFF: AI_OFF ?? "", GROQ_API_KEY: GROQ_API_KEY ?? "" }); t.mock.timers.reset(); });
  Object.assign(process.env, { AI_OFF: "", GROQ_API_KEY: "test" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 3_600_000 }); // Past the wait of the test above.
  await currentOverview();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ error: { message: "x" } }), { status: calls++ ? 400 : 429, headers: { "content-type": "application/json" } }));
  t.mock.method(console, "error", () => {});
  await assert.rejects(askAI("Quem gastou mais?", []), (error: unknown) => error instanceof AskError && error.outage === "failed");
  assert.equal(outage(), null);
});

test("a scale is a whole word, not the start of one", () => {
  assert.deepEqual(unsupported("Roraima teve R$ 51.778 médios por deputado", [51_778], "pt"), []);
  assert.deepEqual(unsupported("Foram R$ 2 milhões", [2_000_000], "pt"), []);
});
