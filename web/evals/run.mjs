// Asks every test question to the running site and checks the answers.
// Usage: npm run eval [-- first last]   (with `npm run dev` running)
import { readFile, writeFile } from "node:fs/promises";

const here = (file) => new URL(file, import.meta.url);
const all = JSON.parse(await readFile(here("questions.json"), "utf8"));
const overview = JSON.parse(await readFile(here("../public/data/overview.json"), "utf8"));
const [first = 1, last = all.length] = process.argv.slice(2).map(Number);
const PAUSE = Number(process.env.EVAL_PAUSE ?? 20) * 1000; // The free tier allows few tokens a minute.

/** Every number in the text, in either notation, with its scale word. */
function numbers(text) {
  const scale = { mil: 1e3, thousand: 1e3, k: 1e3, "milhão": 1e6, "milhões": 1e6, mi: 1e6, million: 1e6, m: 1e6, "bilhão": 1e9, "bilhões": 1e9, bi: 1e9, billion: 1e9, b: 1e9 };
  return [...text.matchAll(/(\d[\d.,\s\u00a0]*\d|\d)[\s\u00a0]*([a-zõã]+)?/gi)].flatMap(([, digits, word]) => {
    const compact = digits.replace(/[\s\u00a0]/g, "");
    const factor = scale[word?.toLowerCase()] ?? 1;
    const decimal = compact.match(/[.,](\d{1,2})$/);
    const whole = (decimal ? compact.slice(0, -decimal[0].length) : compact).replace(/[.,]/g, "");
    return [Number(`${whole}.${decimal?.[1] ?? 0}`) * factor];
  });
}

const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").toLowerCase();

function check(question, reply) {
  const problems = [];
  const found = numbers(reply.answer);
  const expected = question.forecast ? [overview.forecast.find((f) => f.m === question.forecast).v] : (question.numbers ?? []);
  for (const value of expected) {
    if (!found.some((n) => Math.abs(n - value) <= value * 0.01)) problems.push(`missing ${value}`);
  }
  for (const word of question.words ?? []) {
    if (!new RegExp(plain(word)).test(plain(reply.answer))) problems.push(`missing "${word}"`);
  }
  if (question.rows && !reply.results.some((r) => r.rows.length >= question.rows)) problems.push(`expected at least ${question.rows} rows`);
  if (/^(which|how|what)/i.test(question.q) !== /\b(the|was|in|with)\b/i.test(reply.answer)) problems.push("wrong language");
  if (question.no_results && reply.results.length) problems.push("should not have queried");
  return problems;
}

const report = [];
for (const question of all.slice(first - 1, last)) {
  const start = Date.now();
  const response = await fetch("http://localhost:3000/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: question.q, ready: false }),
  });
  const reply = await response.json();
  const problems = response.ok ? check(question, reply) : [`HTTP ${response.status}`];
  report.push({ question: question.q, passed: !problems.length, problems, answer: reply.answer, model: reply.model, seconds: (Date.now() - start) / 1000 });
  console.log(`${problems.length ? "FAIL" : "ok  "} ${question.q}\n     ${reply.answer ?? ""}${problems.length ? `\n     -> ${problems.join("; ")}` : ""}`);
  if (question !== all[last - 1]) await new Promise((resolve) => setTimeout(resolve, PAUSE));
}
console.log(`\n${report.filter((r) => r.passed).length} of ${report.length} passed`);
await writeFile(here("report.json"), `${JSON.stringify(report, null, 2)}\n`);
