"use client";

import { scaleLinear } from "d3-scale";
import { line } from "d3-shape";
import { useEffect, useRef, useState } from "react";
import type { Answer } from "@/lib/agent";
import type { Result } from "@/lib/agent/tools";
import { isElectionYear, STATES, type Month, type Overview } from "@/lib/data";
import { QUESTIONS, type Outage, type QuestionId } from "@/lib/questions";
import { useSettings } from "@/lib/settings";
import { Symbol } from "./Logo";
import { useEntrance } from "./motion";
import { Fade, Rows, useWidth } from "./ui";

/** `busy`: this visitor asked too much. `data`: the database did not answer. */
type Reason = Outage | "busy" | "data";
type Entry = { question: string } & ({ status: "loading" } | { status: "failed"; reason: Reason } | ({ status: "done" } & Answer));

const LABELS: Record<string, [string, string]> = {
  publicity: ["Divulgação do mandato", "Publicity"], air_tickets: ["Passagens aéreas", "Air tickets"],
  vehicle_rental: ["Aluguel de veículos", "Vehicle rental"], local_office: ["Escritório de apoio", "Local office"],
  fuel: ["Combustível", "Fuel"], hotels: ["Hospedagem", "Hotels"], phone: ["Telefonia", "Phone"],
  aircraft_charter: ["Fretamento de aeronaves", "Aircraft charter"], security: ["Segurança", "Security"],
  meals: ["Alimentação", "Meals"], consulting: ["Consultorias", "Consulting"], postage: ["Correios", "Postage"],
  taxi_tolls_parking: ["Táxi, pedágio e estacionamento", "Taxi, tolls and parking"],
  housing_supplement: ["Complemento do auxílio-moradia", "Housing supplement"], other: ["Outras", "Other"],
  year: ["Ano", "Year"], month: ["Mês", "Month"], state: ["Estado", "State"], party: ["Partido", "Party"],
  category: ["Categoria", "Category"], deputy: ["Deputado", "Deputy"], supplier: ["Fornecedor", "Supplier"],
};

/** Answers are for reading, so they keep to a narrow column. */
const COLUMN = "mx-auto w-full max-w-[calc(680*var(--u))]";

type Light = (year: number, month: number) => boolean;
type Topic = { name: string; questions: [text: string, light: Light][] };

const during = (...years: number[]): Light => (y) => years.includes(y);
const LIGHTS: Record<QuestionId, Light> = {
  parties: during(2025), fuel: during(2024), states: during(2025),
  categories: during(2026), companies: during(2025), largest: during(2026),
  publicity: (y) => y >= 2015, monthly: during(2025), pandemic: (y, m) => y === 2020 && m >= 3,
  december: (_, m) => m === 12, accuracy: (y) => y >= 2019, election: (y, m) => isElectionYear(y) && m >= 7 && m <= 9,
};

function useTopics(): Topic[] {
  const { t } = useSettings();
  const list = (...ids: QuestionId[]) => ids.map((id): [string, Light] => [t(...QUESTIONS[id]), LIGHTS[id]]);
  return [
    { name: t("Quem gasta", "Who spends"), questions: list("parties", "fuel", "states") },
    { name: t("Para onde vai", "Where it goes"), questions: list("categories", "companies", "largest") },
    { name: t("Ao longo do tempo", "Over time"), questions: list("publicity", "monthly", "pandemic") },
    { name: t("O que vem", "What comes next"), questions: list("december", "accuracy", "election") },
  ];
}

const Glyph = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden><path d={d} /></svg>
);

/** Every month as a building by the water. With a question in view, only its months stay lit. */
function Skyline({ months, light, className = "" }: { months: Month[]; light?: Light; className?: string }) {
  const largest = Math.max(...months.map((p) => p.v));
  const ground = 78;
  return (
    <svg viewBox={`0 0 ${months.length} 100`} preserveAspectRatio="none" className={`block w-full ${className}`} aria-hidden>
      <defs>
        <linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="4" y2={ground}><stop offset="0" stopColor="#ffd68a" /><stop offset="0.35" stopColor="#cf8a26" /><stop offset="1" stopColor="#3d2a0e" /></linearGradient>
        <linearGradient id="lamp" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="4" y2={ground}><stop offset="0" stopColor="#ffe3ab" /><stop offset="0.7" stopColor="#f2b651" /><stop offset="1" stopColor="#a86f1f" /></linearGradient>
        <linearGradient id="water" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={ground} y2="100"><stop offset="0" stopColor="#cf8a26" stopOpacity="0.2" /><stop offset="1" stopColor="#cf8a26" stopOpacity="0" /></linearGradient>
      </defs>
      {months.map((p, i) => {
        const h = (p.v / largest) * (ground - 4), on = !light || light(p.y, p.m);
        return (
          <g key={i} className="transition-opacity duration-500" opacity={on ? 1 : 0.14} style={{ transitionDelay: light && on ? `${i * 1.5}ms` : "0ms" }}>
            <rect className="building" style={{ animationDelay: `${i * 5}ms` }} x={i} y={ground - h} width={0.72} height={h} fill={light && on ? "url(#lamp)" : "url(#sky)"} />
            <rect x={i} y={ground + 1} width={0.72} height={Math.min(21, h * 0.45)} fill="url(#water)" />
          </g>
        );
      })}
    </svg>
  );
}

export function Ask({ data }: { data: Overview }) {
  const { t, lang } = useSettings();
  const topics = useTopics();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [question, setQuestion] = useState("");
  const [outage, setOutage] = useState<Outage | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const latest = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController>(null);
  const last = entries.at(-1), loading = last?.status === "loading";
  const count = entries.length;
  useEffect(() => { if (count) latest.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [count, loading]);

  // A used-up quota comes back, so the notice is checked again while it is up.
  useEffect(() => {
    const check = new AbortController();
    const look = () => {
      if (document.hidden) return;
      fetch("/api/ask", { signal: check.signal }).then((r) => r.json()).then((r: { outage: Outage | null }) => setOutage(r.outage)).catch(() => {});
    };
    if (outage === null) look();
    const timer = outage === "quota" ? setInterval(look, 30_000) : undefined;
    return () => { check.abort(); clearInterval(timer); };
  }, [outage]);

  const [year, month] = data.lastComplete;
  const months = data.monthly.filter((p) => p.y < year || (p.y === year && p.m <= month));
  const known = topics.flatMap((topic) => topic.questions);
  /** The months a question is about: ours are set by hand; in others, the years written in them. */
  const lightOf = (text: string): Light | undefined => {
    const match = known.find(([q]) => q === text);
    if (match) return match[1];
    const years = (text.match(/\b20\d\d\b/g) ?? []).map(Number).filter((y) => y >= 2009 && y <= year);
    return years.length ? (y) => years.includes(y) : undefined;
  };
  const asked = new Set(entries.map((e) => e.question));
  // After an answer: the rest of the same topic first, then the others.
  const home = topics.find((topic) => topic.questions.some(([q]) => q === last?.question));
  const next = [...new Set([...(home?.questions ?? []), ...known].map(([q]) => q))].filter((q) => !asked.has(q)).slice(0, 2);

  async function send(text: string, replace = false) {
    const wanted = text.trim();
    if (wanted.length < 3 || loading) return;
    const before = replace ? entries.slice(0, -1) : entries;
    const history = before.flatMap((e) => (e.status === "done" ? [{ question: e.question, answer: e.answer, lang: e.lang }] : [])).slice(-3);
    const controller = new AbortController();
    request.current = controller;
    const finish = (entry: Entry) => { if (request.current === controller) setEntries([...before, entry]); };
    setQuestion("");
    setPointed(null);
    setEntries([...before, { question: wanted, status: "loading" }]);
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: wanted, history, lang }),
        signal: controller.signal,
      });
      const reply = (await response.json()) as Answer & { error?: Reason };
      if (response.ok) {
        finish({ question: wanted, status: "done", ...reply });
        if (reply.model !== "ready") setOutage(null);
      } else {
        finish({ question: wanted, status: "failed", reason: reply.error ?? "failed" });
        if (reply.error === "off" || reply.error === "quota") setOutage(reply.error);
      }
    } catch {
      finish({ question: wanted, status: "failed", reason: "failed" });
    }
  }
  const stop = () => {
    request.current?.abort();
    request.current = null;
    if (last) setQuestion(last.question);
    setEntries((list) => list.slice(0, -1));
    field.current?.focus();
  };

  const reasons: Record<Reason, string> = {
    off: t("A IA não está disponível agora.", "The AI is not available right now."),
    quota: t("A IA atingiu o limite de consultas. Tente de novo mais tarde.", "The AI has reached its query limit. Try again later."),
    failed: t("A IA não conseguiu responder desta vez.", "The AI could not answer this time."),
    busy: t("Você fez muitas perguntas em pouco tempo. Tente de novo em alguns minutos.", "You asked many questions in a short time. Try again in a few minutes."),
    data: t("Não foi possível consultar os dados agora.", "The data could not be checked just now."),
  };

  // No box: the question is written on a line, and the line lights up.
  const composer = (
    <form onSubmit={(e) => { e.preventDefault(); send(question); }} className="group flex items-end gap-5 border-b border-faint transition-colors duration-300 focus-within:border-light hover:border-muted focus-within:hover:border-light">
      <textarea
        ref={field} rows={1} value={question} maxLength={400} onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(question); } }}
        placeholder={count ? t("Faça outra pergunta", "Ask another question") : t("Escreva sua pergunta", "Write your question")}
        aria-label={t("Sua pergunta", "Your question")}
        className={`block max-h-40 min-w-0 flex-1 resize-none [field-sizing:content] bg-transparent outline-none placeholder:text-muted/70 ${count ? "py-3.5 text-[length:calc(16*var(--u))] leading-relaxed" : "py-4 font-display font-medium text-[length:calc(36*var(--u))] leading-[1.1] max-sm:text-[28px]"}`}
      />
      {loading
        ? <button type="button" onClick={stop} className="mb-3 h-[calc(38*var(--u))] shrink-0 rounded-md border border-faint px-4 text-[length:calc(14*var(--u))] hover:border-muted">{t("Parar", "Stop")}</button>
        : <button type="submit" disabled={question.trim().length < 3} className={`${count ? "mb-2.5" : "mb-4"} h-[calc(38*var(--u))] shrink-0 rounded-md bg-light px-5 text-[length:calc(14*var(--u))] font-medium text-page transition-[background,color] duration-300 hover:brightness-110 disabled:cursor-default disabled:bg-raised disabled:text-muted`}>{t("Perguntar", "Ask")}</button>}
    </form>
  );

  if (!count) return (
    <section className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto" aria-label={t("Pergunte aos dados", "Ask the data")}>
      <div className="mt-auto shrink-0 pt-4">
        <h2 className="font-display text-[clamp(50px,min(15vh,10vw),210px)] leading-[0.9] font-medium text-balance">{t("O que você quer saber?", "What do you want to know?")}</h2>
        <p className="mt-3 mb-[2.5vh] text-[length:calc(15*var(--u))] leading-relaxed text-muted">{t("A IA consulta as despesas publicadas e mostra de onde veio cada número.", "The AI checks the published expenses and shows where each number came from.")}</p>
        {composer}
        {outage && (
          <p role="status" className="rise mt-3 flex items-center gap-2.5 text-[length:calc(13*var(--u))] text-muted">
            <span className="size-1.5 shrink-0 rounded-full bg-light" />{reasons[outage]} {t("As perguntas abaixo têm resposta pronta.", "The questions below have ready answers.")}
          </p>
        )}
        <div className="mt-[3vh] grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4" onPointerLeave={() => setPointed(null)}>
          {topics.map((topic) => (
            <div key={topic.name}>
              <h3 className="mb-1.5 font-display text-[length:calc(22*var(--u))] leading-tight font-medium">{topic.name}</h3>
              <ul>{topic.questions.map(([q]) => <Suggestion key={q} text={q} onPick={() => send(q)} onPoint={setPointed} />)}</ul>
            </div>
          ))}
        </div>
      </div>
      <Skyline months={months} light={lightOf(pointed ?? question)} className="mt-[3vh] min-h-[110px] flex-1 basis-0" />
    </section>
  );

  return (
    <section className="flex min-h-0 flex-1 flex-col max-lg:min-h-[75vh]" aria-label={t("Pergunte aos dados", "Ask the data")}>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        <div className={COLUMN}>
          {entries.map((entry, i) => {
            // Asking again only helps when the failure may have been a one-off.
            const retry = entry.status === "failed" && (entry.reason === "failed" || entry.reason === "data");
            const newest = i === count - 1, light = lightOf(entry.question);
            const charts = entry.status === "done" ? entry.results.filter(drawable) : [];
            return (
              <article key={i} ref={newest ? latest : null} className={`border-line pt-6 pb-9 not-first:border-t ${newest ? "min-h-full" : ""}`}>
                <h3 className="rise font-display text-[length:calc(29*var(--u))] leading-[1.08] font-medium text-balance">{entry.question}</h3>
                <div className="mt-3">
                  {entry.status === "loading" && <p className="flex items-center gap-3 text-[length:calc(16*var(--u))] text-muted"><span className="thinking"><Symbol size={16} /></span>{t("Consultando os dados…", "Checking the data…")}</p>}
                  {entry.status === "failed" && (
                    <div className="border-l-2 border-light pl-4 text-[length:calc(16*var(--u))] leading-[1.6]">
                      <p>{reasons[entry.reason]}</p>
                      {newest && next.length > 0 && entry.reason !== "data" && <p className="mt-1 text-[length:calc(14*var(--u))] text-muted">{t("Estas perguntas têm resposta pronta e continuam funcionando:", "These questions have ready answers and still work:")}</p>}
                    </div>
                  )}
                  {entry.status === "done" && (
                    <>
                      <Prose text={entry.answer} />
                      {charts.map((result, n) => <Evidence key={n} result={result} />)}
                      {!charts.length && light && (
                        <figure className="rise mt-6" style={{ animationDelay: "350ms" }}>
                          <Skyline months={months} light={light} className="h-[calc(96*var(--u))]" />
                          <figcaption className="mt-1 text-[length:calc(12*var(--u))] text-muted">{t("Gasto mensal desde 2009. Acesos, os meses da pergunta.", "Monthly spending since 2009. Lit: the months in question.")}</figcaption>
                        </figure>
                      )}
                      <Tools entry={entry} />
                    </>
                  )}
                  {newest && entry.status !== "loading" && (retry || next.length > 0) && (
                    <ul className="mt-6 space-y-1">
                      {(retry ? [entry.question] : []).concat(next).map((q, n) => (
                        <li key={q}><button type="button" onClick={() => send(q, retry && n === 0)} className="group flex items-center gap-2.5 py-1 text-left text-[length:calc(14*var(--u))] text-muted transition-colors hover:text-ink"><span className="transition-colors group-hover:text-light"><Glyph size={13} d="M3 8h10M8.500 3.500 13 8l-4.500 4.500" /></span>{retry && n === 0 ? t("Tentar de novo", "Try again") : q}</button></li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      <div className={`${COLUMN} shrink-0 pt-2`}>
        {composer}
        <div className="mt-2.5 flex items-center justify-between gap-4 text-[length:calc(12*var(--u))] text-muted">
          <span>{t("A IA pode errar. Confira na consulta de cada resposta.", "AI can make mistakes. Check the query behind each answer.")}</span>
          <button type="button" disabled={loading} onClick={() => setEntries([])} className="shrink-0 transition-colors hover:text-ink disabled:opacity-50">{t("Nova conversa", "New conversation")}</button>
        </div>
      </div>
    </section>
  );
}

function Suggestion({ text, onPick, onPoint }: { text: string; onPick: () => void; onPoint?: (text: string | null) => void }) {
  return (
    <li>
      <button
        type="button" onClick={onPick} onPointerEnter={() => onPoint?.(text)} onFocus={() => onPoint?.(text)} onBlur={() => onPoint?.(null)}
        className="relative w-full border-t border-line py-[calc(9*var(--u))] text-left text-[length:calc(14*var(--u))] leading-snug text-muted transition-colors before:absolute before:-top-px before:left-0 before:h-px before:w-full before:origin-left before:scale-x-0 before:bg-light before:transition-transform before:duration-500 hover:text-ink hover:before:scale-x-100 focus-visible:text-ink"
      >{text}</button>
    </li>
  );
}

const overTime = (r: Result) => r.groups.length > 0 && r.groups.every((g) => g === "year" || g === "month");
const drawable = (r: Result) => r.kind === "expenses" || (r.rows.length > 1 && r.groups.length > 0) || r.groups.length === 2;

/** The answer comes into focus word by word, with the amounts in bold. */
function Prose({ text }: { text: string }) {
  let word = 0;
  return (
    <p className="text-[length:calc(16.5*var(--u))] leading-[1.65] whitespace-pre-line text-ink/75">
      {text.replaceAll("**", "").split(/(R\$\s?[\d.,]*\d(?:\s(?:mil|milhões|milhão|bilhões|bilhão|mi|bi|million|billion|thousand)\b)?|[\d.,]*\d%)/).map((part, i) => i % 2
        ? <strong key={i} className="word font-semibold text-ink" style={{ animationDelay: `${word++ * 28}ms` }}>{part}</strong>
        : part.split(/(?<=\s)/).map((w, n) => <span key={`${i}-${n}`} className="word" style={{ animationDelay: `${word++ * 28}ms` }}>{w}</span>))}
    </p>
  );
}

function Tools({ entry }: { entry: Answer }) {
  const { t } = useSettings();
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState(false);
  const button = "flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors hover:bg-raised hover:text-ink aria-expanded:text-ink";
  const copy = async () => {
    try { await navigator.clipboard.writeText(entry.answer.replaceAll("**", "")); } catch { return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <>
      <div className="mt-4 -ml-2 flex flex-wrap items-center gap-1 text-[length:calc(12.5*var(--u))] text-muted">
        <button type="button" onClick={copy} className={button}><Glyph size={14} d={copied ? "m3 8.500 3.500 3.500L13 4.500" : "M5.500 5.500h8v8h-8ZM10.500 5.500v-3h-8v8h3"} />{copied ? t("Copiado", "Copied") : t("Copiar", "Copy")}</button>
        {entry.results.length > 0 && <button type="button" aria-expanded={query} onClick={() => setQuery(!query)} className={button}><Glyph size={14} d="m5 4.500-3.500 3.500L5 11.500M11 4.500l3.500 3.500-3.500 3.500M9 3 7 13" />{t("Ver consulta", "View query")}</button>}
        {entry.model === "ready" && <span className="ml-auto pr-1">{t("Resposta pronta, sem IA", "Ready answer, no AI")}</span>}
      </div>
      {query && entry.results.map((result, i) => <pre key={i} className="pop mt-2 overflow-x-auto border border-line bg-page p-4 text-[length:calc(12*var(--u))] leading-relaxed text-ink/85">{result.sql}</pre>)}
    </>
  );
}

function Evidence({ result }: { result: Result }) {
  const { t } = useSettings();
  const labels = useLabels(result.measure);
  const { groups, rows, kind } = result;
  const partial = result.partial.some(Boolean);
  const chart = kind === "expenses" ? <Expenses rows={rows} /> : overTime(result) ? <Trend result={result} /> : groups.length === 1 ? <Bars result={result} /> : <Pairs result={result} />;
  const measure = { total: t("Gasto total", "Total spending"), average_per_deputy_month: t("Média mensal por deputado", "Monthly average per deputy"), entries: t("Número de lançamentos", "Number of entries") }[result.measure];
  return (
    <figure className="rise mt-6 border border-line bg-surface" style={{ animationDelay: "350ms" }}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-[calc(20*var(--u))] py-[calc(13*var(--u))] text-[length:calc(14*var(--u))] font-medium">
        {kind === "expenses" ? t("Maiores despesas", "Largest expenses") : measure}
        {kind !== "expenses" && <span className="text-[length:calc(12.5*var(--u))] font-normal text-muted">{t("por", "by")} {groups.map((g) => labels.head(g).toLowerCase()).join(t(" e ", " and "))}</span>}
      </figcaption>
      <div className="px-[calc(20*var(--u))] py-[calc(14*var(--u))]">{chart}</div>
      {partial && (
        <p className="flex items-center gap-2.5 border-t border-line px-[calc(20*var(--u))] py-[calc(11*var(--u))] text-[length:calc(12.5*var(--u))] text-muted">
          <span className="text-light"><Glyph size={14} d="M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM8 4.500V8l2.500 1.500" /></span>
          {kind === "expenses"
            ? t("Ainda chegam notas dos meses mais recentes, então a lista pode mudar.", "Invoices for the latest months are still arriving, so the list may change.")
            : t("Ainda chegam notas dos meses mais recentes, então o valor vai subir.", "Invoices for the latest months are still arriving, so the amount will rise.")}
        </p>
      )}
    </figure>
  );
}

function useLabels(measure: Result["measure"]) {
  const { t, lang, month, compact, money, number } = useSettings();
  return {
    name: (group: string, value: string | number | null) => {
      if (value === null) return t("Não informado", "Not stated");
      if (group === "month") return month(Number(value));
      if (group === "state") return STATES[value] ?? String(value);
      if (group === "category") return LABELS[value]?.[lang === "pt" ? 0 : 1] ?? String(value);
      return String(value);
    },
    head: (group: string) => LABELS[group]?.[lang === "pt" ? 0 : 1] ?? group,
    short: (value: number) => (measure === "entries" ? number(value) : compact(value)),
    full: (value: number) => (measure === "entries" ? number(value) : money(value)),
  };
}

/** The first five; the rest on request. */
function Bars({ result }: { result: Result }) {
  const { t } = useSettings();
  const labels = useLabels(result.measure);
  const [all, setAll] = useState(false);
  const group = result.groups[0], few = 5;
  return (
    <>
      <Rows className="[&>li]:h-[calc(34*var(--u))] [&>li]:flex-none [&>li]:grid-cols-[minmax(0,40%)_1fr_auto] [&>li]:text-[length:calc(14*var(--u))]" items={result.rows.slice(0, all ? undefined : few).map((row, i) => {
        const value = Number(row.value);
        return { key: String(i), rank: i + 1, name: labels.name(group, row[group]), value, text: labels.short(value), hint: `${labels.name(group, row[group])}|${labels.full(value)}` };
      })} />
      {result.rows.length > few && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-2 flex items-center gap-2 text-[length:calc(13*var(--u))] text-ink/75 transition-colors hover:text-ink">
          <span className={`text-light transition-transform ${all ? "rotate-180" : ""}`}><Glyph size={12} d="m3 6 5 5 5-5" /></span>
          {all ? t("Mostrar menos", "Show fewer") : t(`Mostrar os ${result.rows.length}`, `Show all ${result.rows.length}`)}
        </button>
      )}
    </>
  );
}

function Trend({ result }: { result: Result }) {
  const labels = useLabels(result.measure);
  const { t } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(720);
  const [active, setActive] = useState<number | null>(null);
  const { rows, groups } = result;
  const name = (row: (typeof rows)[number]) => [...groups].sort().map((g) => labels.name(g, row[g])).join(" ");
  const drawn = useEntrance(1600);
  const firstPartial = result.partial.indexOf(true);
  const solid = firstPartial < 0 ? rows : rows.slice(0, firstPartial);
  const height = 170, left = 62, right = 26, top = 12, bottom = 26;
  const x = scaleLinear([0, rows.length - 1], [left, width - right]);
  const y = scaleLinear([Math.min(0, ...rows.map((r) => Number(r.value))), Math.max(...rows.map((r) => Number(r.value)))], [height - bottom, top]).nice(3);
  const path = line<(typeof rows)[number]>().x((_, i) => x(i)).y((r) => y(Number(r.value)));
  const every = Math.ceil(rows.length / (width < 480 ? 5 : 12));
  const shown = active ?? Math.max(0, solid.length - 1);
  return (
    <div ref={ref}>
      <svg
        width={width} height={height} className="block touch-pan-y" role="img" aria-label={rows.map((r) => `${name(r)}: ${labels.full(Number(r.value))}`).join("; ")}
        onPointerMove={(e) => setActive(Math.round(Math.min(rows.length - 1, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
        onPointerLeave={() => setActive(null)}
      >
        {y.ticks(3).map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
            <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{labels.short(tick)}</text>
          </g>
        ))}
        {rows.map((r, i) => (rows.length - 1 - i) % every === 0 && (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{name(r)}</text>
        ))}
        <defs><Fade id="trend" color="#cf8a26" /><clipPath id="trend-drawn"><rect width={width * drawn} height={height} /></clipPath></defs>
        <g clipPath="url(#trend-drawn)">
        {solid.length > 1 && <path d={`${path(solid)}L${x(solid.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="url(#trend)" />}
        <path d={path(solid) ?? ""} fill="none" stroke="var(--color-light)" strokeWidth={2.5} strokeLinejoin="round" />
        {firstPartial > 0 && (
          <path
            d={line<number>().x((i) => x(i)).y((i) => y(Number(rows[i].value)))(rows.map((_, i) => i).slice(firstPartial - 1))!}
            fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeDasharray="3 5" strokeLinecap="round"
          />
        )}
        </g>
        {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={height - bottom} stroke="var(--color-muted)" />}
        <circle cx={x(shown)} cy={y(Number(rows[shown].value))} r={5} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
      </svg>
      <p className="mt-1 text-[length:calc(13*var(--u))] text-muted">
        <strong className="font-semibold text-ink">{labels.full(Number(rows[shown].value))}</strong> · {name(rows[shown])}
        {active === null && ` · ${t("passe o mouse para ver os outros", "hover to see the others")}`}
      </p>
    </div>
  );
}

function Pairs({ result }: { result: Result }) {
  const labels = useLabels(result.measure);
  const { t } = useSettings();
  return (
    <div className="max-h-72 overflow-auto" tabIndex={0}>
      <table className="w-full text-[length:calc(13*var(--u))]">
        <thead className="sticky top-0 bg-surface text-left text-muted">
          <tr>{[...result.groups.map(labels.head), t("Valor", "Value")].map((h, i) => <th key={h} className={`border-b border-line py-2 pr-4 font-medium ${i === result.groups.length ? "text-right" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {result.rows.map((row, i) => (
            <tr key={i} style={{ animationDelay: `${Math.min(i, 20) * 28}ms`, backgroundSize: `${(100 * Math.abs(Number(row.value))) / Math.max(...result.rows.map((q) => Math.abs(Number(q.value))), 1)}% 1px` }} className="ledger-row border-b border-line/60">
              {result.groups.map((g) => <td key={g} className="py-1.5 pr-4">{labels.name(g, row[g])}</td>)}
              <td className="py-1.5 pr-4 text-right">{labels.full(Number(row.value))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Expenses({ rows }: { rows: Result["rows"] }) {
  const labels = useLabels("total");
  const { t, date } = useSettings();
  return (
    <ul className="text-[length:calc(14*var(--u))]">
      {rows.map((row, i) => (
        <li key={i} style={{ animationDelay: `${i * 60}ms` }} className="rise flex justify-between gap-4 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
          <span className="min-w-0">
            <span className="block truncate">{row.supplier ?? t("Não informado", "Not stated")}</span>
            <span className="text-[length:calc(12*var(--u))] text-muted">{row.deputy} · {labels.name("category", row.category)}{row.date ? ` · ${date(String(row.date))}` : ""}</span>
          </span>
          <span className="shrink-0 text-right">
            {labels.full(Number(row.value))}
            {String(row.invoice ?? "").startsWith("https://") && (
              <a href={String(row.invoice)} target="_blank" rel="noreferrer" className="block text-[length:calc(12*var(--u))] text-light underline underline-offset-2">{t("Ver nota", "View invoice")}</a>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
