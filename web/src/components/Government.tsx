"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useEffect, useMemo, useState } from "react";
import { governmentsIn, monthOf, type Executive, type Government as Term, type Overview } from "@/lib/data";
import { toToday } from "@/lib/prices";
import { useSettings, type useUrlParams } from "@/lib/settings";
import { Segmented } from "./controls";
import { Count, turn, useEntrance } from "./motion";
import { Fade, Key, Panel, Rows, Tooltip, useScale, useSize } from "./ui";

const CHOSEN = "var(--color-light)", OTHER = "var(--color-second)";
const PANDEMIC = [monthOf([2020, 3]), monthOf([2021, 12])];
/** The month from which ministers can be told apart from the rest of the staff. */
const MINISTERS_FROM = monthOf([2019, 1]);
const inPandemic = (month: number) => month >= PANDEMIC[0] && month <= PANDEMIC[1];
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : 0);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const years = (term: Term) => { const from = Math.floor(term.from / 12), to = Math.floor(term.to / 12); return from === to ? String(from) : `${from}–${to}`; };

type Point = { month: number; value: number };

/** Travel, ministers and cards of the federal government, by presidency. Its file is loaded when the reader comes here. */
export function Government({ data, url }: { data: Overview; url: ReturnType<typeof useUrlParams> }) {
  const { t } = useSettings();
  const [executive, setExecutive] = useState<Executive | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    fetch("/data/executive.json", { signal: request.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Executive>) : Promise.reject(new Error(String(r.status)))))
      .then(setExecutive)
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, []);
  if (executive) return <Presidencies data={data} executive={executive} url={url} />;
  return (
    <p role={failed ? "alert" : "status"} className="grid flex-1 place-items-center text-[length:calc(14*var(--u))] text-muted">
      {failed ? t("Não foi possível abrir os dados do governo federal. Tente de novo em alguns minutos.", "The federal government's data could not be opened. Try again in a few minutes.") : t("Abrindo os dados do governo federal…", "Opening the federal government's data…")}
    </p>
  );
}

function Presidencies({ data, executive, url: [params, update] }: { data: Overview; executive: Executive; url: ReturnType<typeof useUrlParams> }) {
  const { t, index, indexName, compact, money, month, number, percent } = useSettings();
  const today = useMemo(() => toToday(data, index), [data, index]);
  const first = monthOf(executive.first), last = monthOf(executive.lastComplete);
  const points: Point[] = executive.travel.map((v, i) => ({ month: first + i, value: v * today(first + i) }));
  const terms = governmentsIn(first, last);
  const term = terms.find((g) => slug(g.name) === params.get("president")) ?? terms[terms.length - 1];
  const choose = (g: Term) => update({ president: g === terms[terms.length - 1] ? null : slug(g.name) });
  const of = (g: Term) => points.filter((p) => p.month >= g.from && p.month <= g.to);
  const average = (g: Term) => mean(of(g).map((p) => p.value));
  const highest = Math.max(...points.map((p) => p.value));
  const trips = mean(executive.trips.slice(term.from - first, term.to - first + 1));
  const calm = of(term).filter((p) => !inPandemic(p.month)), hit = calm.length < of(term).length;
  const when = (m: number, style: "short" | "long" = "short") => `${month((m % 12) + 1, style)} ${Math.floor(m / 12)}`;
  const error = executive.accuracy[0];

  return (
    <div className="flex flex-1 flex-col gap-3 lg:min-h-[660px]">
      <div role="group" aria-label={t("Presidentes", "Presidents")} className="grid shrink-0 grid-cols-2 gap-px border border-line bg-line lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {terms.map((g) => {
          const on = g === term, list = of(g);
          return (
            <button key={g.name} type="button" aria-pressed={on} onClick={() => choose(g)} className="group relative flex items-end justify-between gap-3 bg-surface px-4 pt-3.5 pb-3 text-left transition-colors last:odd:col-span-2 hover:bg-raised lg:last:odd:col-span-1">
              <span className="absolute inset-x-0 -top-px h-[2px] origin-left bg-light transition-transform duration-500" style={{ transform: `scaleX(${on ? 1 : 0})` }} />
              <span className="min-w-0">
                <span className={`block font-display text-[length:calc(24*var(--u))] leading-tight font-medium transition-colors ${on ? "text-ink" : "text-muted group-hover:text-ink"}`}>{g.name}</span>
                <span className="block text-[length:calc(12.5*var(--u))] whitespace-nowrap text-muted">{years(g)}<br />{compact(average(g))}{t(" por mês", " a month")}</span>
              </span>
              {/* As wide as the time in office. */}
              <span className="flex h-[calc(40*var(--u))] w-[38%] shrink-0 items-end max-xl:hidden" aria-hidden>
                {Array.from({ length: 48 }, (_, i) => (
                  <span key={i} className="mr-px min-w-0 flex-1 transition-[background] duration-500 last:mr-0" style={{ height: `${(100 * (list[i]?.value ?? 0)) / highest}%`, background: on ? CHOSEN : "var(--color-faint)" }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(340px,33%)]">
        <div className="grid min-h-0 min-w-0 gap-3 lg:grid-rows-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <Panel
            title={t(`No período ${term.name}, o governo federal gastou ${compact(average(term))} por mês em viagens`, `In the ${term.name} years, the federal government spent ${compact(average(term))} a month on travel`)}
            note={t(`Passagens e diárias pagas pelo governo, em dinheiro de hoje, pelo ${indexName}.`, `Tickets and daily allowances paid by the government, in today's money, by ${indexName}.`)
              + (term === terms[0] ? t(` Deste período, só há dados de ${years(term)}.`, ` From these years, there is only data for ${years(term)}.`) : "")}
            about={
              <>
                {t("Ficam de fora os voos da FAB, que não têm preço publicado, as viagens de mais de 90 dias e, para comparar os governos com a mesma régua, as Forças Armadas e o Itamaraty, que só entraram no sistema entre 2015 e 2021.",
                  "Left out are Air Force flights, which have no published price, trips of over 90 days and, so that every government is measured alike, the armed forces and the foreign ministry, which only joined the system between 2015 and 2021.")}
                <span className="mt-2 block">
                  {t(`O portal só tem dados completos desde 2014. Uma viagem aparece depois que as contas dela fecham, por isso os meses depois de ${when(last, "long")} são previsão. Ela errou ${percent(error.model)} em média ao prever o mês seguinte, contra ${percent(error.naive)} de repetir o ano anterior, sem contar a pandemia.`,
                    `The portal only has complete data since 2014. A trip appears once its accounts are settled, so the months after ${when(last, "long")} are a forecast. It missed the next month by ${percent(error.model)} on average, against ${percent(error.naive)} for repeating the year before, leaving out the pandemic.`)}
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
          <Cards executive={executive} today={today} chosen={term} />
        </div>
        <People executive={executive} today={today} term={term} />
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
        onPointerMove={(e) => setActive(clamp(Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left))))}
        onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onClick={() => holder && choose(holder)}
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
        {yearly.map((year, i) => i % every === 0 && x(year * 12) < width - 26 * k && <text key={year} x={x(year * 12)} y={height - 6} className="fill-muted text-[length:calc(12*var(--u))]">{year}</text>)}
        <rect x={x(PANDEMIC[0] - 0.5)} y={top} width={x(PANDEMIC[1]) - x(PANDEMIC[0] - 1)} height={height - top - bottom} fill={OTHER} opacity={0.06} />
        <line x1={x(PANDEMIC[0] - 0.5)} x2={x(PANDEMIC[1] + 0.5)} y1={top} y2={top} stroke={OTHER} strokeWidth={2} opacity={0.6} />
        <text x={x(PANDEMIC[0] - 0.5)} y={top - 7 * k} className="fill-muted text-[length:calc(12*var(--u))]">{t("Pandemia", "Pandemic")}</text>
        <g clipPath="url(#federal-reach)">
          {terms.map((g) => g !== term && <path key={g.name} d={path(piece(g))!} fill="none" stroke="var(--color-faint)" strokeWidth={1.8 * k} strokeLinejoin="round" />)}
          <path d={under(piece(term))!} fill="url(#federal-fade)" />
          <path d={path(piece(term))!} fill="none" stroke={CHOSEN} strokeWidth={2.4 * k} strokeLinejoin="round" />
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

const UNITS = ["office", "abin", "guard"] as const;
const COLORS = { office: CHOSEN, abin: OTHER, guard: "var(--color-ramp-3)" };

/** The Presidency's cards: an average month of each government, split by who paid. */
function Cards({ executive: { cards }, today, chosen }: { executive: Executive; today: (month: number) => number; chosen: Term }) {
  const { t, compact, money, percent, month } = useSettings();
  const p = useEntrance(1500, 500);
  const first = monthOf(cards.first), last = first + cards.office.length - 1;
  const published = cards.office.map((v, i) => (v === null ? null : first + i)).filter((m): m is number => m !== null);
  const of = (values: (number | null)[], months: number[]) => mean(months.map((m) => (values[m - first] ?? 0) * today(m)));
  const rows = governmentsIn(first, last).filter((g) => g.to - g.from > 0).map((g) => {
    const months = published.filter((m) => m >= g.from && m <= g.to);
    const parts = { office: of(cards.office, months), abin: of(cards.abin, months), guard: of(cards.security, months) + of(cards.vice, months) };
    const total = parts.office + parts.abin + parts.guard;
    return { ...g, parts, total, secret: total ? of(cards.secret, months) / total : 0 };
  });
  const largest = Math.max(...rows.map((r) => r.total));
  const row = rows.find((r) => r.name === chosen.name) ?? rows[rows.length - 1];
  // Rounded down, because 99.97% is not all of it.
  const secret = percent(Math.floor(1000 * row.secret) / 10);
  const names = { office: t("Secretaria que atende o presidente", "Office that serves the president"), abin: t("Abin", "Intelligence agency"), guard: t("Segurança e vice", "Security and vice president") };
  return (
    <Panel
      title={t(`${secret} do cartão da Presidência no período ${row.name} é sigiloso`, `${secret} of the Presidency's card spending in the ${row.name} years is secret`)}
      about={t(
        `O portal publica o valor, mas não o que foi comprado. A lei permite o sigilo por segurança, e a Abin trabalha quase toda sob ele. São médias por mês da compra, de ${month(cards.first[1], "long")} de ${cards.first[0]} a ${month((last % 12) + 1, "long")} de ${Math.floor(last / 12)}, em dinheiro de hoje.`,
        `The portal publishes the amount, but not what was bought. The law allows secrecy for security reasons, and almost all of the intelligence agency's spending is under it. These are averages by month of purchase, from ${month(cards.first[1], "long")} ${cards.first[0]} to ${month((last % 12) + 1, "long")} ${Math.floor(last / 12)}, in today's money.`,
      )}
      table={{
        head: [t("Presidente", "President"), ...UNITS.map((u) => names[u]), t("Total por mês", "Total a month"), t("Sigiloso", "Secret")],
        rows: rows.map((r) => [r.name, ...UNITS.map((u) => money(r.parts[u])), money(r.total), percent(Math.floor(1000 * r.secret) / 10)]),
        values: rows.map((r) => r.total),
      }}
    >
      <div className="mb-1.5 flex flex-wrap gap-x-5">{UNITS.map((u) => <Key key={u} color={COLORS[u]} shape="box">{names[u]}</Key>)}</div>
      <ul className="flex min-h-0 flex-1 flex-col">
        {rows.map((r, i) => (
          <li key={r.name} className={`grid min-h-[calc(20*var(--u))] flex-1 grid-cols-[calc(76*var(--u))_1fr_auto] items-center gap-x-3 text-[length:calc(13*var(--u))] leading-none transition-colors ${r === row ? "text-ink" : "text-muted"}`}>
            <span>{r.name}</span>
            <span className="flex h-[calc(9*var(--u))] gap-[2px]" style={{ width: `${(100 * r.total * turn(p, i, rows.length)) / largest}%` }}>
              {UNITS.map((u) => <span key={u} data-hint={`${r.name}, ${names[u].toLowerCase()}|${compact(r.parts[u])}`} className="min-w-px transition-opacity duration-500 last:rounded-r-[3px]" style={{ flex: `${r.parts[u]} 0 0`, background: COLORS[u], opacity: r === row ? 1 : 0.5 }} />)}
            </span>
            <span className="min-w-[calc(112*var(--u))] text-right font-medium">{compact(r.total)}<span className="font-normal text-muted">{t(" por mês", " a month")}</span></span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const LISTED = 12;

/** Who travelled in the chosen presidency: each minister, or everyone in each ministry. */
function People({ executive, today, term }: { executive: Executive; today: (month: number) => number; term: Term }) {
  const { t, lang, compact, money, number, percent } = useSettings();
  const [asked, setAsked] = useState<"people" | "ministries">("people");
  const first = monthOf(executive.first), known = term.from >= MINISTERS_FROM, by = known ? asked : "ministries";
  const inTerm = (i: number) => first + i >= term.from && first + i <= term.to;
  const ministers = executive.ministers.map((m) => {
    const list = m.trips.filter(([i]) => inTerm(i));
    return { key: m.n, name: m.n, detail: m[lang], value: sum(list.map(([i, v]) => v * today(first + i))), trips: sum(list.map(([, , n]) => n)) };
  }).filter((m) => m.trips).sort((a, b) => b.value - a.value);
  const months = term.to - term.from + 1;
  const ministries = executive.ministries.map((m) => ({ key: m.pt, name: m[lang], detail: undefined, value: sum(m.values.map((v, i) => (inTerm(i) ? v * today(first + i) : 0))) / months, trips: 0 })).filter((m) => m.value > 0).sort((a, b) => b.value - a.value);
  const rows = by === "people" ? ministers : ministries, total = sum(rows.map((r) => r.value));
  return (
    <Panel
      title={by === "people" ? t(`${rows[0].name} teve o maior gasto com viagens entre os ministros`, `${rows[0].name} had the highest travel spending among ministers`) : t(`${rows[0].name}: ${percent(Math.round((100 * rows[0].value) / total))} do gasto com viagens`, `${rows[0].name}: ${percent(Math.round((100 * rows[0].value) / total))} of travel spending`)}
      note={by === "people"
        ? t(`Total das viagens oficiais no período ${term.name}, em dinheiro de hoje. Voos da FAB não entram.`, `Total of official trips in the ${term.name} years, in today's money. Air Force flights are not included.`)
        : t(`Média por mês no período ${term.name}, com todos os servidores.${known ? "" : " O portal só identifica os ministros a partir de 2019."}`, `Monthly average in the ${term.name} years, with all staff.${known ? "" : " The portal only identifies ministers from 2019 on."}`)}
      table={by === "people"
        ? { head: [t("Ministro", "Minister"), t("Ministério", "Ministry"), t("Viagens", "Trips"), t("Gasto", "Spending")], rows: ministers.map((m) => [m.name, m.detail, number(m.trips), money(m.value)]), values: ministers.map((m) => m.value) }
        : { head: [t("Ministério", "Ministry"), t("Por mês", "A month"), t("Parte do total", "Share")], rows: ministries.map((m) => [m.name, money(m.value), percent((100 * m.value) / total)]), values: ministries.map((m) => m.value) }}
    >
      {known && (
        <div className="-mt-1 mb-2"><Segmented label={t("Ver por", "View by")} value={by} onChange={setAsked} options={[["people", t("Ministros", "Ministers")], ["ministries", t("Ministérios", "Ministries")]]} /></div>
      )}
      <Rows
        key={`${term.name}-${by}`}
        // Short screens keep the largest ones; the table has them all.
        className="[@media(min-width:1024px)_and_(max-height:800px)]:[&>li:nth-child(n+10)]:hidden"
        items={rows.slice(0, LISTED).map((r) => ({ ...r, text: compact(r.value), hint: by === "people" ? `${r.detail}, ${number(r.trips)} ${r.trips === 1 ? t("viagem", "trip") : t("viagens", "trips")}|${money(r.value)}` : `${percent((100 * r.value) / total)} ${t("do gasto", "of spending")}|${money(r.value)}` }))}
      />
    </Panel>
  );
}
