"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useEffect, useMemo, useState } from "react";
import { governmentsIn, monthOf, type Executive, type Government as Term, type Overview } from "@/lib/data";
import { toToday } from "@/lib/prices";
import { useSettings, type useUrlParams } from "@/lib/settings";
import { Segmented } from "./controls";
import { Count, useEntrance } from "./motion";
import { byTouch, Fade, Key, Panel, pointing, Rows, Tooltip, useScale, useSize } from "./ui";

const CHOSEN = "var(--color-light)", OTHER = "var(--color-second)";
const PANDEMIC = [monthOf([2020, 3]), monthOf([2021, 12])];
/** The month from which ministers can be told apart from the rest of the staff. */
const MINISTERS_FROM = monthOf([2019, 1]);
const inPandemic = (month: number) => month >= PANDEMIC[0] && month <= PANDEMIC[1];
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : 0);
/** "Lula 3" never breaks into two lines. */
const whole = (name: string) => name.replace(" ", "\u00a0");
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const years = (term: Term) => { const from = Math.floor(term.from / 12), to = Math.floor(term.to / 12); return from === to ? String(from) : `${from}–${to}`; };

const lengthOf = (term: Term) => term.to - term.from + 1;

type Point = { month: number; value: number };

type Loaded = { data: Executive | null; failed: boolean; retry: () => void };

/** The federal government's file. Loaded when the reader first comes to it, and kept after that. */
export function useExecutive(wanted: boolean): Loaded {
  const [executive, setExecutive] = useState<Executive | null>(null);
  const [failed, setFailed] = useState(false);
  // Leaving and coming back tries again.
  if (!wanted && failed) setFailed(false);
  const missing = wanted && !executive && !failed;
  useEffect(() => {
    if (!missing) return;
    const request = new AbortController();
    fetch("/data/executive.json", { signal: request.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Executive>) : Promise.reject(new Error(String(r.status)))))
      .then(setExecutive)
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [missing]);
  return { data: executive, failed, retry: () => setFailed(false) };
}

/** Travel, ministers and cards of the federal government, by presidency. */
export function Government({ data, executive, url }: { data: Overview; executive: Loaded; url: ReturnType<typeof useUrlParams> }) {
  const { t } = useSettings();
  if (executive.data) return <Presidencies data={data} executive={executive.data} url={url} />;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[length:calc(14*var(--u))] text-muted">
      <p role={executive.failed ? "alert" : "status"}>
        {executive.failed ? t("Não foi possível abrir os dados do governo federal.", "The federal government's data could not be opened.") : t("Abrindo os dados do governo federal…", "Opening the federal government's data…")}
      </p>
      {executive.failed && <button type="button" onClick={executive.retry} className="border-b border-light/60 pb-0.5 text-ink transition-colors hover:border-light">{t("Tentar de novo", "Try again")}</button>}
    </div>
  );
}

function Presidencies({ data, executive, url: [params, update] }: { data: Overview; executive: Executive; url: ReturnType<typeof useUrlParams> }) {
  const { t, index, indexName, compact, money, month, number, percent } = useSettings();
  const today = useMemo(() => toToday(data, index), [data, index]);
  const first = monthOf(executive.first), last = monthOf(executive.lastComplete);
  const points: Point[] = executive.travel.map((v, i) => ({ month: first + i, value: v * today(first + i) }));
  const terms = governmentsIn(first, last);
  // A presidency is the first choice once it has a full year: January alone is half of an average month.
  const usual = [...terms].reverse().find((g) => lengthOf(g) >= 12) ?? terms[terms.length - 1];
  const term = terms.find((g) => slug(g.name) === params.get("president")) ?? usual;
  const choose = (g: Term) => update({ president: g === usual ? null : slug(g.name) });
  const of = (g: Term) => points.filter((p) => p.month >= g.from && p.month <= g.to);
  const average = (g: Term) => mean(of(g).map((p) => p.value));
  const highest = Math.max(...points.map((p) => p.value));
  const leftOut = mean(executive.leftOut.map((v, i) => ({ month: first + i, value: v * today(first + i) })).filter((p) => p.month >= term.from && p.month <= term.to).map((p) => p.value));
  const trips = mean(executive.trips.slice(term.from - first, term.to - first + 1));
  const calm = of(term).filter((p) => !inPandemic(p.month)), hit = calm.length < of(term).length;
  const when = (m: number, style: "short" | "long" = "short") => `${month((m % 12) + 1, style)} ${style === "long" ? t("de ", "") : ""}${Math.floor(m / 12)}`;
  const error = executive.accuracy[0];

  return (
    <div className="flex flex-1 flex-col gap-3 lg:min-h-[900px] xl:min-h-[660px] xl:[@media(max-height:750px)]:min-h-[720px]">
      <div role="group" aria-label={t("Presidentes", "Presidents")} className={`grid shrink-0 grid-cols-2 gap-px border border-line bg-line xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none ${terms.length > 5 ? "lg:grid-cols-3" : "lg:grid-cols-5"}`}>
        {terms.map((g) => {
          const on = g === term, list = of(g);
          return (
            <button key={g.name} type="button" aria-pressed={on} onClick={() => choose(g)} className="group relative bg-surface px-4 pt-3.5 pb-3 text-left transition-colors last:odd:col-span-2 hover:bg-raised lg:last:odd:col-span-1">
              <span className="absolute inset-x-0 -top-px h-[2px] origin-left bg-light transition-transform duration-500" style={{ transform: `scaleX(${on ? 1 : 0})` }} />
              <span className="flex h-[calc(68*var(--u))] flex-wrap items-end gap-x-3 overflow-hidden">
                <span className="min-w-[calc(118*var(--u))]">
                  <span className={`block font-display text-[length:calc(24*var(--u))] leading-tight font-medium transition-colors ${on ? "text-ink" : "text-muted group-hover:text-ink"}`}>{g.name}</span>
                  <span className="block text-[length:calc(12.5*var(--u))] whitespace-nowrap text-muted">{years(g)}<br />{compact(average(g))}{t(" por mês", " a month")}</span>
                </span>
                {/* As wide as the time in office. Without room for it, it wraps to a line that is not seen. */}
                <span className="ml-auto flex h-[calc(40*var(--u))] max-w-[calc(112*var(--u))] min-w-[calc(60*var(--u))] flex-1 items-end max-xl:hidden" aria-hidden>
                  {Array.from({ length: 48 }, (_, i) => (
                    <span key={i} className="mr-px min-w-0 flex-1 transition-[background] duration-500 last:mr-0" style={{ height: `${(100 * (list[i]?.value ?? 0)) / highest}%`, background: on ? CHOSEN : "var(--color-faint)" }} />
                  ))}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(340px,33%)]">
        <div className="grid min-h-0 min-w-0 gap-3 lg:grid-rows-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel
            title={t(`No período ${whole(term.name)}, o governo federal gastou ${compact(average(term))} por mês em viagens`, `In the ${whole(term.name)} years, the federal government spent ${compact(average(term))} a month on travel`)}
            note={t(`Passagens e diárias ${term === terms[0] ? `de ${years(term)}` : `até ${when(term.to, "long")}`}, em dinheiro de hoje, pelo ${indexName}. Sem as Forças Armadas e o Itamaraty.`,
              `${term === terms[0] ? `In ${years(term)}` : `Through ${when(term.to, "long")}`}, in today's money, by ${indexName}. Without the armed forces and the foreign service.`)}
            about={
              <>
                {t(`Para comparar os governos com a mesma régua, ficam de fora as Forças Armadas e o Itamaraty, que só entraram no sistema entre 2015 e 2021, e as viagens de mais de 90 dias, que demoram a aparecer. O que o portal registra delas soma mais ${compact(leftOut)} por mês neste período. Também não entram os voos da FAB, que não têm preço publicado, nem as viagens que o portal marca como não realizadas, mesmo quando parte delas foi paga.`,
                  `So that every government is measured alike, this leaves out the armed forces and the foreign service, which only joined the system between 2015 and 2021, and trips of over 90 days, which take long to appear. What the portal records of them adds another ${compact(leftOut)} a month in these years. Air Force flights, which have no published price, are not included either, nor are trips that the portal marks as not taken, even when part of them was paid.`)}
                <span className="mt-2 block">
                  {t("Viagem tem época: janeiro custa menos da metade de um mês comum. Por isso, a média de quem governou só parte de um ano não se compara direto com a dos outros. Se cada mês do ano tivesse o mesmo peso, Dilma 2 e Temer ficariam quase iguais.",
                    "Travel has seasons: January costs less than half of an average month. So the average of a president who governed for part of a year does not compare directly with the others. If every month of the year weighed the same, Dilma 2 and Temer would be almost equal.")}
                </span>
                <span className="mt-2 block">
                  {t(`O portal só tem dados completos desde 2014. Uma viagem aparece depois que as contas dela fecham, por isso os meses depois de ${when(last, "long")} são previsão. Ela errou ${percent(error.model)} em média ao prever o mês seguinte, contra ${percent(error.naive)} de repetir o ano anterior, sem contar a pandemia e o ano seguinte a ela.`,
                    `The portal only has complete data since 2014. A trip appears once its accounts are settled, so the months after ${when(last, "long")} are a forecast. It missed the next month by ${percent(error.model)} on average, against ${percent(error.naive)} for repeating the year before, leaving out the pandemic and the year after it.`)}
                </span>
              </>
            }
            table={{
              head: [t("Mês", "Month"), t("Presidente", "President"), t("Gasto", "Spending"), t("Viagens", "Trips")],
              rows: points.map((p, i) => [when(p.month), terms.find((g) => p.month <= g.to)!.name, money(p.value), number(executive.trips[i])]).reverse(),
              values: points.map((p) => p.value).reverse(),
            }}
          >
            <div className="mb-1 flex flex-wrap items-baseline gap-x-7 gap-y-1">
              <Figure value={trips} format={(v) => number(Math.round(v / 100) * 100)} text={t("viagens por mês", "trips a month")} />
              {hit && <Figure value={mean(calm.map((p) => p.value))} format={compact} text={t("por mês, sem os meses da pandemia", "a month, without the pandemic months")} />}
              <span className="ml-auto flex flex-wrap gap-x-5"><Key color={OTHER}>{t("Média de cada governo", "Average of each government")}</Key><Key color="#5f4a26" shape="box">{t("Previsão, faixa de 80%", "Forecast, 80% range")}</Key></span>
            </div>
            <Timeline {...{ points, terms, term, choose, when, highest }} trips={executive.trips} forecast={executive.forecast.map((f) => { const m = monthOf([f.y, f.m]), k = today(m); return { month: m, value: f.v * k, lo: f.lo * k, hi: f.hi * k, received: f.received * k }; })} />
          </Panel>
          <Cards executive={executive} today={today} chosen={term} when={when} choose={(name) => { const g = terms.find((g) => g.name === name); if (g) choose(g); }} choosable={terms.map((g) => g.name)} />
        </div>
        <People executive={executive} today={today} term={term} when={when} />
      </div>
    </div>
  );
}

function Figure({ value, format, text }: { value: number; format: (value: number) => string; text: string }) {
  return (
    <span className="flex items-baseline gap-2.5">
      <span className="font-display text-[length:calc(30*var(--u))] leading-none font-medium"><Count value={value} format={format} /></span>
      <span className="text-[length:calc(13*var(--u))] text-muted">{text}</span>
    </span>
  );
}

type Expected = Point & { lo: number; hi: number; received: number };

/** Every month since 2014. The chosen presidency is lit, and each one has a line at its average. */
function Timeline({ points, trips, forecast, terms, term, choose, when, highest }: {
  points: Point[]; trips: number[]; forecast: Expected[]; terms: Term[]; term: Term; choose: (term: Term) => void; when: (month: number, style?: "short" | "long") => string; highest: number;
}) {
  const { t, compact, number } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([860, 240]);
  const k = useScale(), p = useEntrance(2200, 150), opened = useEntrance(900, 2100);
  const [active, setActive] = useState<number | null>(null);
  const start = 72 * k, end = 10 * k, top = 20 * k, bottom = 24 * k;
  const first = points[0].month, known = points[points.length - 1], last = forecast[forecast.length - 1]?.month ?? known.month;
  const x = scaleLinear([first, last], [start, width - end]);
  const y = scaleLinear([0, 1.04 * Math.max(highest, ...forecast.map((f) => f.hi))], [height - bottom, top]);
  const path = line<Point>().x((d) => x(d.month)).y((d) => y(d.value)).curve(curveMonotoneX);
  const under = area<Point>().x((d) => x(d.month)).y0(y(0)).y1((d) => y(d.value)).curve(curveMonotoneX);
  // Each piece reaches the first month of the next one, so that the line has no gaps.
  const piece = (g: Term) => points.filter((d) => d.month >= g.from && d.month <= g.to + 1);
  const fan = [{ ...known, lo: known.value, hi: known.value }, ...forecast];
  const range = area<(typeof fan)[number]>().x((d) => x(d.month)).y0((d) => y(d.lo)).y1((d) => y(d.hi)).curve(curveMonotoneX);
  const clamp = (month: number) => Math.min(last, Math.max(first, month));
  const move = (delta: number) => setActive((m) => clamp((m ?? (delta > 0 ? first - 1 : last + 1)) + delta));
  const at = active === null ? null : { real: points[active - first], next: forecast.find((f) => f.month === active) };
  const shown = at?.real ?? at?.next, holder = active === null ? null : terms.find((g) => active <= g.to) ?? null;
  const yearly = Array.from({ length: Math.floor(last / 12) - Math.floor(first / 12) + 1 }, (_, i) => Math.floor(first / 12) + i);
  const every = width < 560 ? 3 : 1;
  return (
    <div ref={ref} className="relative min-h-[220px] flex-1 lg:min-h-0">
      <svg
        width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y"
        aria-label={t("Gasto com viagens por mês. Use as setas para percorrer os meses.", "Travel spending by month. Use the arrow keys to move between months.")}
        {...pointing((px) => setActive(clamp(Math.round(x.invert(px)))), () => setActive(null))} onClick={() => { if (holder && !byTouch()) choose(holder); }}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); if (e.key === "Enter" && holder) choose(holder); }}
      >
        <defs>
          <Fade id="federal-fade" color="#cf8a26" from={0.4} />
          <clipPath id="federal-reach"><rect width={start + (x(known.month) - start + 3) * p} height={height} /></clipPath>
          <clipPath id="federal-ahead"><rect x={x(known.month)} width={Math.max(0, (width - x(known.month)) * opened)} height={height} /></clipPath>
        </defs>
        {y.ticks(4).map((tick) => (
          <g key={tick}>
            <line x1={start} x2={width - end} y1={y(tick)} y2={y(tick)} stroke={tick ? "var(--color-grid)" : "var(--color-faint)"} />
            <text x={start - 10 * k} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
          </g>
        ))}
        {yearly.map((year, i) => i % every === 0 && x(year * 12) < width - 32 * k && <text key={year} x={x(year * 12)} y={height - 6} className="fill-muted text-[length:calc(12*var(--u))]">{year}</text>)}
        <rect x={x(PANDEMIC[0] - 0.5)} y={top} width={x(PANDEMIC[1]) - x(PANDEMIC[0] - 1)} height={height - top - bottom} fill={OTHER} opacity={0.06} />
        <line x1={x(PANDEMIC[0] - 0.5)} x2={x(PANDEMIC[1] + 0.5)} y1={top} y2={top} stroke={OTHER} strokeWidth={2} opacity={0.6} />
        <text x={x(PANDEMIC[0] - 0.5)} y={top - 7 * k} className="fill-muted text-[length:calc(12*var(--u))]">{t("Pandemia", "Pandemic")}</text>
        <g clipPath="url(#federal-reach)">
          {terms.map((g) => g !== term && <path key={g.name} d={path(piece(g))!} fill="none" stroke="var(--color-faint)" strokeWidth={1.8 * k} strokeLinejoin="round" />)}
          <path d={under(piece(term))!} fill="url(#federal-fade)" />
          <path d={path(piece(term))!} fill="none" stroke={CHOSEN} strokeWidth={2.4 * k} strokeLinejoin="round" />
          {piece(term).length === 1 && <circle cx={x(term.from)} cy={y(piece(term)[0].value)} r={3.5 * k} fill={CHOSEN} />}
          {terms.map((g) => {
            const level = y(mean(points.filter((d) => d.month >= g.from && d.month <= g.to).map((d) => d.value)));
            return <line key={g.name} x1={x(g.from)} x2={x(g.to)} y1={level} y2={level} stroke={g === term ? "var(--color-ink)" : OTHER} strokeWidth={1.6 * k} opacity={g === term ? 1 : 0.75} />;
          })}
        </g>
        <g clipPath="url(#federal-ahead)">
          <path d={range(fan)!} fill={CHOSEN} opacity={0.24} />
          <path d={path(fan)!} fill="none" stroke={CHOSEN} strokeWidth={2.2 * k} strokeDasharray={`${2 * k} ${5 * k}`} strokeLinecap="round" />
        </g>
        {shown && (
          <g>
            <line x1={x(shown.month)} x2={x(shown.month)} y1={top} y2={height - bottom} stroke="var(--color-muted)" opacity={0.6} />
            <circle cx={x(shown.month)} cy={y(shown.value)} r={4.5 * k} fill={holder === term || at?.next ? CHOSEN : OTHER} stroke="var(--color-surface)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {shown && at && (
        <Tooltip
          x={x(shown.month)} y={height / 2} width={width} title={when(shown.month, "long")} figure={compact(shown.value)} unit={at.next ? t("previstos", "expected") : undefined}
          details={at.next
            ? [{ name: t("Faixa de 80%", "80% range"), value: `${compact(at.next.lo)} – ${compact(at.next.hi)}` }, { name: t("Contas já fechadas", "Settled so far"), value: compact(at.next.received) }]
            : [{ name: t("Presidente", "President"), value: holder?.name ?? "" }, { name: t("Viagens", "Trips"), value: number(trips[shown.month - first]) }]}
        />
      )}
    </div>
  );
}

/** From the ground up: the warm ones together, and the agency on top. */
const UNITS = ["office", "guard", "abin"] as const;
type Unit = (typeof UNITS)[number];
const COLORS: Record<Unit, [string, string]> = { office: ["#f2b651", "#cf8a26"], guard: ["#a06c1c", "#7d5517"], abin: ["#b4c0c5", "#87959b"] };
type Bill = { month: number; parts: Record<Unit, number>; total: number; secret: number; officeSecret: number };

/** The Presidency's cards. Every month since the end of 2012 is a bar, split by who paid. */
function Cards({ executive: { cards }, today, chosen, choose, choosable, when }: {
  executive: Executive; today: (month: number) => number; chosen: Term; choose: (name: string) => void; choosable: string[]; when: (month: number, style?: "short" | "long") => string;
}) {
  const { t, indexName, compact, money, percent } = useSettings();
  const first = monthOf(cards.first), last = first + cards.office.length - 1;
  const bills = cards.office.map((v, i): Bill | null => {
    if (v === null) return null;
    const k = today(first + i), parts = { office: v * k, abin: (cards.abin[i] ?? 0) * k, guard: ((cards.security[i] ?? 0) + (cards.vice[i] ?? 0) + (cards.other[i] ?? 0)) * k };
    return { month: first + i, parts, total: parts.office + parts.abin + parts.guard, secret: (cards.secret[i] ?? 0) * k, officeSecret: (cards.officeSecret[i] ?? 0) * k };
  });
  const rows = governmentsIn(first, last).map((g) => {
    const list = bills.filter((b): b is Bill => b !== null && b.month >= g.from && b.month <= g.to), of = (pick: (b: Bill) => number) => mean(list.map(pick));
    const total = of((b) => b.total), office = of((b) => b.parts.office);
    return { ...g, officeSecret: office ? of((b) => b.officeSecret) / office : 0, parts: { office, abin: of((b) => b.parts.abin), guard: of((b) => b.parts.guard) }, total, secret: total ? of((b) => b.secret) / total : 0 };
  });
  const row = rows.find((r) => r.name === chosen.name) ?? rows[rows.length - 1];
  const names: Record<Unit, string> = { office: t("Administração da Presidência", "Presidency administration"), abin: t("Abin", "Intelligence agency"), guard: t("Segurança, vice e outros", "Security, VP and others") };
  // Rounded down, because 99.97% is not all of it.
  const share = (value: number) => percent(Math.floor(1000 * value) / 10);
  return (
    <Panel
      title={t(`${share(row.secret)} do cartão da Presidência no período ${whole(row.name)} é sigiloso`, `${share(row.secret)} of the Presidency's card spending in the ${whole(row.name)} years is secret`)}
      note={t(`Média de compras por mês, em dinheiro de hoje, pelo ${indexName}.`, `Average purchases a month, in today's money, by ${indexName}.`)}
      about={t(
        `Cada barra é um mês de compras, de ${when(first, "long")} a ${when(last, "long")}. A Administração da Presidência paga as despesas do presidente e da equipe. Das compras sigilosas, o portal publica o valor, mas não a data nem quem recebeu. A lei permite o sigilo por segurança. No período ${whole(row.name)}, ele cobre ${share(row.officeSecret)} do gasto da Administração da Presidência.`,
        `Each bar is a month of purchases, from ${when(first, "long")} to ${when(last, "long")}. The Presidency administration pays for the president and the staff. Of secret purchases, the portal publishes the amount, but not the date or who was paid. The law allows secrecy for security reasons. In the ${whole(row.name)} years, it covers ${share(row.officeSecret)} of what the Presidency administration spent.`,
      )}
      table={{
        head: [t("Presidente", "President"), ...UNITS.map((u) => names[u]), t("Total por mês", "Total a month"), t("Sigiloso", "Secret")],
        rows: rows.map((r) => [r.name, ...UNITS.map((u) => money(r.parts[u])), money(r.total), share(r.secret)]),
        values: rows.map((r) => r.total),
      }}
    >
      <div className="@container flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-x-[calc(28*var(--u))] gap-y-3 @lg:flex-row">
          <dl className="grid shrink-0 grid-cols-2 gap-x-5 gap-y-2.5 @max-sm:[&>:first-child]:col-span-2 @sm:grid-cols-3 @lg:w-[calc(182*var(--u))] @lg:grid-cols-1 @lg:content-evenly @lg:gap-y-1.5">
            {UNITS.map((u) => (
              <div key={u} className="flex flex-col border-l-2 pl-3" style={{ borderColor: COLORS[u][0] }}>
                <dt className="order-2 mt-1 text-[length:calc(12*var(--u))] leading-tight text-muted">{names[u]}</dt>
                <dd className="font-display text-[length:calc(25*var(--u))] leading-none font-medium whitespace-nowrap"><Count value={row.parts[u]} format={compact} /></dd>
              </div>
            ))}
          </dl>
          <Bills {...{ bills, first, rows, row, names, choose, choosable, when, share }} />
        </div>
      </div>
    </Panel>
  );
}

type Holder = Term & { total: number };

function Bills({ bills, first, rows, row, names, choose, choosable, when, share }: {
  bills: (Bill | null)[]; first: number; rows: Holder[]; row: Holder; names: Record<Unit, string>; choose: (name: string) => void; choosable: string[]; when: (month: number, style?: "short" | "long") => string; share: (value: number) => string;
}) {
  const { t, compact } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([600, 160]);
  const k = useScale(), arrived = useEntrance(50) > 0;
  const [active, setActive] = useState<number | null>(null);
  const narrow = width < 480, top = 6 * k, bottom = 40 * k, gap = 8 * k;
  // Each government is a block, with some air before the next.
  const step = (width - gap * (rows.length - 1)) / bills.length, bar = Math.max(1, step - Math.max(1, step * 0.28));
  const place = (month: number) => (month - first) * step + gap * rows.findIndex((r) => month <= r.to);
  // Where a short presidency has no room for the currency, the figures beside the chart still show it.
  const tight = !narrow && Math.min(...rows.slice(0, -1).map((r) => lengthOf(r) * step)) < 58 * k;
  const y = scaleLinear([0, Math.max(...bills.map((b) => b?.total ?? 0))], [height - bottom, top]);
  const holder = (month: number) => rows.find((r) => month <= r.to)!;
  const nearest = (px: number) => {
    const at = rows.findIndex((r) => px < place(r.to) + step + gap / 2), r = rows[at < 0 ? rows.length - 1 : at];
    return Math.min(r.to, Math.max(r.from, r.from + Math.floor((px - place(r.from)) / step)));
  };
  const move = (delta: number) => setActive((m) => Math.min(first + bills.length - 1, Math.max(first, (m ?? (delta > 0 ? first - 1 : first + bills.length)) + delta)));
  const shown = active === null ? null : bills[active - first];
  return (
    <div ref={ref} className="relative min-h-[170px] flex-1 lg:min-h-[120px] xl:min-h-0">
      <svg
        width={width} height={height} role="img" tabIndex={0} className={`absolute inset-0 block touch-pan-y ${active !== null && choosable.includes(holder(active).name) ? "cursor-pointer" : ""}`}
        aria-label={t("Gasto do cartão por mês. Use as setas para percorrer os meses.", "Card spending by month. Use the arrow keys to move between months.")}
        {...pointing((px) => setActive(nearest(px)), () => setActive(null))} onClick={() => { if (active !== null && !byTouch()) choose(holder(active).name); }}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); if (e.key === "Enter" && active !== null) choose(holder(active).name); }}
      >
        <defs>
          {UNITS.map((u) => (
            <linearGradient key={u} id={`card-${u}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={COLORS[u][0]} /><stop offset="1" stopColor={COLORS[u][1]} /></linearGradient>
          ))}
        </defs>
        {rows.map((r) => {
          const on = r === row, left = place(r.from), right = place(r.to) + bar;
          // The name of a new presidency is wider than its few months, so it ends with them.
          const atEnd = r === rows[rows.length - 1] && width - left < 70 * k || narrow && left > width / 2;
          return (
            <g key={r.name}>
              <g style={{ filter: on ? "drop-shadow(0 0 7px rgb(242 182 81 / 0.22))" : undefined }}>
                {bills.slice(r.from - first, r.to - first + 1).map((b, i) => {
                  if (!b) return null;
                  let from = 0;
                  // Lying on each other without a gap, and round only at the top.
                  const x = place(b.month), ground = height - bottom, crown = y(b.total), round = Math.min(bar / 2, 2.5 * k, ground - crown);
                  const shape = `M${x},${ground}V${crown + round}q0,${-round} ${round},${-round}h${bar - 2 * round}q${round},0 ${round},${round}V${ground}Z`;
                  return (
                    <g key={b.month} className="transition-transform duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)]" style={{ transform: `scaleY(${arrived ? 1 : 0})`, transformOrigin: `0 ${height - bottom}px`, transitionDelay: `${(r.from - first + i) * 6}ms` }}>
                      <path d={shape} fill="var(--color-faint)" opacity={0.75} />
                      <clipPath id={`card-${b.month}`}><path d={shape} /></clipPath>
                      <g clipPath={`url(#card-${b.month})`} opacity={on ? 1 : 0} className="transition-opacity duration-500" style={{ transitionDelay: `${i * 8}ms` }}>
                        {UNITS.map((u) => {
                          const base = y(from), tip = y((from += b.parts[u]));
                          return base > tip && <rect key={u} x={x} y={tip} width={bar} height={base - tip} fill={`url(#card-${u})`} />;
                        })}
                      </g>
                    </g>
                  );
                })}
              </g>
              <line x1={left} x2={right} y1={height - bottom + 5 * k} y2={height - bottom + 5 * k} stroke={on ? CHOSEN : "var(--color-line)"} strokeWidth={on ? 2 : 1} className="transition-[stroke] duration-500" />
              {(!narrow || on) && (
                <text x={atEnd ? right : left} textAnchor={atEnd ? "end" : "start"} y={height - bottom + 20 * k} className={`text-[length:calc(12*var(--u))] ${on ? "fill-ink font-medium" : "fill-muted"}`}>
                  {r.name}<tspan x={atEnd ? right : left} dy={15 * k} className="fill-muted font-normal">{tight ? compact(r.total).replace(/^R\$\s*/, "") : compact(r.total)}</tspan>
                </text>
              )}
            </g>
          );
        })}
        {active !== null && <rect x={place(active) - (step - bar) / 2} y={top} width={step} height={height - top - bottom} fill="var(--color-ink)" opacity={0.12} />}
      </svg>
      {active !== null && (
        <Tooltip
          x={place(active) + bar / 2} y={(height - bottom) / 2} width={width} title={`${when(active, "long")}, ${holder(active).name}`} figure={shown ? compact(shown.total) : "–"} unit={shown ? undefined : t("ainda não publicado", "not published yet")}
          details={shown ? [...[...UNITS].reverse().filter((u) => shown.parts[u] > 0).map((u) => ({ name: names[u], value: compact(shown.parts[u]), color: COLORS[u][0] })), { name: t("Sigiloso", "Secret"), value: share(shown.total ? shown.secret / shown.total : 0) }] : []}
        />
      )}
    </div>
  );
}

const LISTED = 12;

/** Who travelled in the chosen presidency: each minister, or everyone in each ministry. */
function People({ executive, today, term, when }: { executive: Executive; today: (month: number) => number; term: Term; when: (month: number, style?: "short" | "long") => string }) {
  const { t, lang, indexName, compact, money, number, percent } = useSettings();
  const [asked, setAsked] = useState<"people" | "ministries">("people");
  const first = monthOf(executive.first), known = term.from >= MINISTERS_FROM;
  const inTerm = (i: number) => first + i >= term.from && first + i <= term.to;
  const ministers = executive.ministers.map((m) => {
    const list = m.trips.filter(([i]) => inTerm(i));
    return { key: m.n, name: m.n, detail: m[lang], value: sum(list.map(([i, v]) => v * today(first + i))), trips: sum(list.map(([, , n]) => n)) };
  }).filter((m) => m.trips).sort((a, b) => b.value - a.value);
  const by = ministers.length ? asked : "ministries", months = lengthOf(term);
  const ministries = executive.ministries.map((m) => ({ key: m.pt, name: m[lang], detail: m.without?.[lang === "pt" ? 0 : 1], value: sum(m.values.map((v, i) => (inTerm(i) ? v * today(first + i) : 0))) / months, trips: 0 })).filter((m) => m.value > 0).sort((a, b) => b.value - a.value);
  const withDetail = (m: { name: string; detail?: string }) => <>{m.name}{m.detail && <span className="block text-[length:calc(11.5*var(--u))] font-normal text-muted">{m.detail}</span>}</>;
  const rows = by === "people" ? ministers : ministries, total = sum(rows.map((r) => r.value));
  return (
    <Panel
      title={by === "people" ? t(`${rows[0].name} teve o maior gasto com viagens entre os ministros`, `${rows[0].name} had the highest travel spending among ministers`) : t(`${rows[0].name}: ${percent(Math.round((100 * rows[0].value) / total))} do gasto com viagens`, `${rows[0].name}: ${percent(Math.round((100 * rows[0].value) / total))} of travel spending`)}
      note={by === "people"
        ? t(`Total das viagens oficiais no período ${whole(term.name)}, até ${when(term.to, "long")}, em dinheiro de hoje, pelo ${indexName}. Voos da FAB não entram.`, `Total of official trips in the ${whole(term.name)} years, through ${when(term.to, "long")}, in today's money, by ${indexName}. Air Force flights are not included.`)
        : t(`Média por mês no período ${whole(term.name)}, com os servidores de cada um.${known ? "" : " A lista de ministros começa em 2019, porque antes o portal quase não registrava o cargo."}`, `Monthly average in the ${whole(term.name)} years, with the staff of each.${known ? "" : " The list of ministers starts in 2019, because before that the portal rarely recorded the role."}`)}
      about={by === "people"
        ? t("Entram as viagens que o portal registra com o cargo de ministro, de qualquer duração. Onde falta o cargo, como em quase todo o ano de 2019, entram as que cada um fez enquanto era ministro. Quem chefiou mais de um ministério aparece naquele em que mais viajou.",
          "These are the trips that the portal records under the role of minister, of any length. Where the role is missing, as in most of 2019, they are the ones each person took while in office. Those who led more than one ministry appear with the one they travelled most for.")
        : t("O portal usa os nomes de hoje para todos os anos. Por isso, órgãos de governos passados podem aparecer em ministérios que ainda não existiam. As viagens de mais de 90 dias, as Forças Armadas e o Itamaraty ficam de fora.",
          "The portal uses today's names for every year, so agencies of past governments may appear in ministries that did not exist yet. Trips of over 90 days, the armed forces and the foreign service are left out.")}
      table={by === "people"
        ? { head: [t("Ministro", "Minister"), t("Viagens", "Trips"), t("Gasto", "Spending")], rows: ministers.map((m) => [withDetail(m), number(m.trips), money(m.value)]), values: ministers.map((m) => m.value) }
        : { head: [t("Ministério", "Ministry"), t("Por mês", "A month"), t("Parte do total", "Share")], rows: ministries.map((m) => [withDetail(m), money(m.value), percent((100 * m.value) / total)]), values: ministries.map((m) => m.value) }}
    >
      {ministers.length > 0 && (
        <div className="-mt-1 mb-2"><Segmented label={t("Ver por", "View by")} value={by} onChange={setAsked} options={[["people", t("Ministros", "Ministers")], ["ministries", t("Ministérios", "Ministries")]]} /></div>
      )}
      <Rows
        key={`${term.name}-${by}`}
        // Short screens keep the largest ones; the table has them all.
        className="[@media(min-width:1024px)_and_(max-height:860px)]:[&>li:nth-child(n+11)]:hidden [@media(min-width:1024px)_and_(max-height:800px)]:[&>li:nth-child(n+10)]:hidden"
        items={rows.slice(0, LISTED).map((r) => ({ ...r, text: compact(r.value), hint: by === "people" ? `${r.detail}, ${number(r.trips)} ${r.trips === 1 ? t("viagem", "trip") : t("viagens", "trips")}|${money(r.value)}` : `${percent((100 * r.value) / total)} ${t("do gasto", "of spending")}|${money(r.value)}` }))}
      />
    </Panel>
  );
}
