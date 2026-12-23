"use client";

import { scaleLinear } from "d3-scale";
import { curveMonotoneX, line } from "d3-shape";
import { useState } from "react";
import { presidentOf, type Overview } from "@/lib/data";
import { useSettings, type useUrlParams } from "@/lib/settings";
import { Count, turn, useEntrance, useTween } from "./motion";
import { Key, Panel, Tooltip, useScale, useSize } from "./ui";

const LATER = "var(--color-light)", EARLIER = "var(--color-second)";
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
/** The first months of 2020's restrictions, counted from January 2019. */
const PANDEMIC = { term: 2019, from: 14, to: 23 };

/** Two presidential terms, month against month. Only months that both have are compared. */
export function Terms({ data, url: [params, update] }: { data: Overview; url: ReturnType<typeof useUrlParams> }) {
  const { t, index, indexName, compact, percent, money, month } = useSettings();
  const [year, last] = data.lastComplete;
  const firsts = Object.keys(data.terms).map(Number);
  const lengthOf = (first: number) => Math.min(48, (year - first) * 12 + last);
  const totals = (first: number) => {
    const categories = Object.values(data.terms[first]);
    return Array.from({ length: lengthOf(first) }, (_, i) => sum(categories.map((c) => c[i])));
  };
  const asked = (params.get("terms") ?? "").split("-").map(Number).filter((first) => firsts.includes(first));
  // The order is that of the clicks: a third choice takes the place of the older one.
  const chosen = new Set(asked).size === 2 ? asked : [2019, 2023];
  const [a, b] = [...chosen].sort((x, y) => x - y);
  const choose = (first: number) => { if (!chosen.includes(first)) update({ terms: `${chosen[1]}-${first}` }); };

  const months = Math.min(lengthOf(a), lengthOf(b));
  const left = totals(a), right = totals(b);
  const average = (list: number[]) => sum(list.slice(0, months)) / months;
  const change = 100 * (average(right) / average(left) - 1);
  const names = presidentOf;
  const span = (first: number) => `${first}–${Math.min(first + 3, year)}`;
  const label = (first: number) => `${names(first)} (${span(first)})`;
  const highest = Math.max(...firsts.flatMap(totals));

  const categories = data.categories.map((c) => ({
    key: c.key, name: t(c.pt, c.en), a: average(data.terms[a][c.key] ?? [0]), b: average(data.terms[b][c.key] ?? [0]),
  })).filter((c) => c.key !== "other").sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a));

  // The result depends on the index, so a choice other than the official one is named.
  const by = index === "ipca" ? "" : t(`, pelo ${indexName}`, `, by ${indexName}`);
  const title = Math.abs(change) < 1
    ? t(`${names(a)} e ${names(b)}: gasto quase igual${by}`, `${names(a)} and ${names(b)}: almost the same spending${by}`)
    : t(`A Câmara gastou ${percent(Math.round(Math.abs(change)))} ${change > 0 ? "a mais" : "a menos"} no período ${names(b)} do que no ${names(a)}${by}`,
      `The Chamber spent ${percent(Math.round(Math.abs(change)))} ${change > 0 ? "more" : "less"} in the ${names(b)} years than in the ${names(a)} years${by}`);

  return (
    <div className="flex flex-1 flex-col gap-3 lg:min-h-[600px]">
      <div role="group" aria-label={t("Governos para comparar", "Terms to compare")} className="grid shrink-0 grid-cols-2 gap-px border border-line bg-line lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {firsts.map((first) => {
          const list = totals(first), color = first === b ? LATER : first === a ? EARLIER : null;
          return (
            <button key={first} type="button" aria-pressed={Boolean(color)} onClick={() => choose(first)} className="group relative flex items-end justify-between gap-4 bg-surface px-4 pt-3.5 pb-3 text-left transition-colors hover:bg-raised xl:px-5">
              <span className="absolute inset-x-0 -top-px h-[2px] origin-left transition-transform duration-500" style={{ background: color ?? "transparent", transform: `scaleX(${color ? 1 : 0})` }} />
              <span className="min-w-0">
                <span className={`block font-display text-[length:calc(24*var(--u))] leading-tight font-medium transition-colors ${color ? "text-ink" : "text-muted group-hover:text-ink"}`}>{names(first)}</span>
                <span className="block text-[length:calc(12.5*var(--u))] text-muted">{span(first)}<br />{compact(sum(list) / list.length)}{t(" por mês", " a month")}</span>
              </span>
              <span className="flex h-[calc(40*var(--u))] w-[42%] shrink-0 items-end max-sm:hidden" aria-hidden>
                {Array.from({ length: 48 }, (_, i) => (
                  <span key={i} className="mr-px min-w-0 flex-1 transition-[background] duration-500 last:mr-0" style={{ height: `${(100 * (list[i] ?? 0)) / highest}%`, background: color ?? "var(--color-faint)", transitionDelay: `${i * 8}ms` }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(340px,33%)]">
        <Panel
          title={title}
          note={t(
            `Média mensal ${months < 48 ? `dos primeiros ${months} meses de cada mandato` : "dos quatro anos de cada mandato"}, em dinheiro de hoje, pelo ${indexName}. Quem gasta são os 513 deputados, de todos os partidos, e não o presidente.`,
            `Monthly average over ${months < 48 ? `the first ${months} months of each term` : "the four years of each term"}, in today's money, by ${indexName}. The money is spent by the 513 deputies, from every party, not by the president.`,
          )}
          table={{
            head: [t("Mês do mandato", "Month of the term"), label(a), label(b)],
            rows: Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [`${month((i % 12) + 1, "long")}, ${t("ano", "year")} ${Math.floor(i / 12) + 1}`, left[i] === undefined ? "" : money(left[i]), right[i] === undefined ? "" : money(right[i])]),
          }}
        >
          <div className="mb-1 flex flex-wrap items-end gap-x-9 gap-y-2">
            {([[a, left, EARLIER], [b, right, LATER]] as const).map(([first, list, color]) => (
              <div key={color} className="flex items-baseline gap-3">
                <span className="font-display text-[length:calc(38*var(--u))] leading-none font-medium"><Count value={average(list)} format={compact} /></span>
                <Key color={color}>{names(first)}</Key>
              </div>
            ))}
          </div>
          <Lines key={`${a}-${b}`} a={{ first: a, values: left }} b={{ first: b, values: right }} />
        </Panel>
        <Panel
          title={t("Onde mudou", "What changed")}
          note={t(`Média mensal por categoria, da maior mudança para a menor`, `Monthly average by category, from the largest change to the smallest`)}
          table={{
            head: [t("Categoria", "Category"), names(a), names(b), t("Mudança", "Change")],
            rows: categories.map((c) => [c.name, money(c.a), money(c.b), c.a ? percent(Math.round(100 * (c.b / c.a - 1)), true) : "–"]),
          }}
        >
          <Changes rows={categories.slice(0, 9)} a={names(a)} b={names(b)} />
        </Panel>
      </div>
    </div>
  );
}

type Line = { first: number; values: number[] };

/** Both terms start on the same line and run side by side. */
function Lines({ a, b }: { a: Line; b: Line }) {
  const { t, compact, money, month, percent } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([900, 380]);
  const k = useScale(), p = useEntrance(2600, 150, "linear");
  const [active, setActive] = useState<number | null>(null);
  const start = 62 * k, end = 18 * k, top = 24 * k, bottom = 28 * k;
  const x = scaleLinear([0, 47], [start, width - end]);
  const y = scaleLinear([0, 1.04 * Math.max(...a.values, ...b.values)], [height - bottom, top]);
  const path = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX);
  // The light runs over the months at one pace; the shorter term stops where its data ends.
  const head = p * 47;
  const pandemic = [a, b].some((term) => term.first === PANDEMIC.term);
  const reached = pandemic ? Math.max(0, Math.min(PANDEMIC.to + 0.5, head) - (PANDEMIC.from - 0.5)) : 0;
  const at = (values: number[], i: number) => { const low = Math.floor(i), high = Math.min(low + 1, values.length - 1); return values[low] + (values[high] - values[low]) * (i - low); };
  const move = (delta: number) => setActive((i) => Math.min(47, Math.max(0, (i ?? (delta > 0 ? -1 : 48)) + delta)));
  const when = (first: number, i: number) => `${month((i % 12) + 1)} ${first + Math.floor(i / 12)}`;
  const shown = active === null ? null : { a: a.values[active], b: b.values[active] };
  return (
    <div ref={ref} className="relative min-h-[260px] flex-1">
      <svg
        width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y"
        aria-label={t("Gasto por mês do mandato. Use as setas para percorrer os meses.", "Spending by month of the term. Use the arrow keys to move between months.")}
        onPointerMove={(e) => setActive(Math.round(Math.min(47, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
        onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); }}
      >
        <defs>
          <clipPath id="terms-reach"><rect width={x(head)} height={height} /></clipPath>
          <filter id="terms-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={6 * k} /></filter>
        </defs>
        {y.ticks(4).map((tick) => (
          <g key={tick}>
            <line x1={start} x2={width - end} y1={y(tick)} y2={y(tick)} stroke={tick ? "var(--color-grid)" : "var(--color-faint)"} />
            <text x={start - 10 * k} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
          </g>
        ))}
        {[0, 1, 2, 3].map((n) => (
          <g key={n}>
            {n > 0 && <line x1={x(n * 12 - 0.5)} x2={x(n * 12 - 0.5)} y1={top} y2={height - bottom} stroke="var(--color-line)" />}
            <text x={(x(n * 12) + x(n * 12 + 11)) / 2} y={height - 7} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{width < 600 ? `${n + 1}º`.replace("º", t("º", "")) : t(`${n + 1}º ano`, `Year ${n + 1}`)}</text>
          </g>
        ))}
        {reached > 0 && (
          <g>
            <rect x={x(PANDEMIC.from - 0.5)} y={top} width={x(reached) - x(0)} height={height - top - bottom} fill="var(--color-second)" opacity={0.06} />
            <line x1={x(PANDEMIC.from - 0.5)} x2={x(PANDEMIC.from - 0.5 + reached)} y1={top} y2={top} stroke="var(--color-second)" strokeWidth={2} opacity={0.6} />
            <text x={x(PANDEMIC.from - 0.5)} y={top - 8 * k} className="fill-muted text-[length:calc(12*var(--u))]">{width < 600 ? t("Pandemia", "Pandemic") : t(`Pandemia, no período ${presidentOf(PANDEMIC.term)}`, `Pandemic, in the ${presidentOf(PANDEMIC.term)} years`)}</text>
          </g>
        )}
        <g clipPath="url(#terms-reach)">
          <path d={path(a.values)!} fill="none" stroke={EARLIER} strokeWidth={2.2 * k} strokeLinejoin="round" />
          <path d={path(b.values)!} fill="none" stroke={LATER} strokeWidth={5 * k} opacity={0.4} filter="url(#terms-glow)" />
          <path d={path(b.values)!} fill="none" stroke={LATER} strokeWidth={2.8 * k} strokeLinejoin="round" />
        </g>
        {([[a, EARLIER], [b, LATER]] as const).map(([term, color]) => {
          const i = active === null ? Math.min(head, term.values.length - 1) : active;
          return (active === null ? p < 1 || term.values.length < 48 : term.values[i] !== undefined) && <circle key={color} cx={x(i)} cy={y(at(term.values, i))} r={5 * k} fill={color} stroke="var(--color-surface)" strokeWidth={2} />;
        })}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={height - bottom} stroke="var(--color-muted)" opacity={0.6} />}
      </svg>
      {active !== null && shown && (
        <Tooltip
          x={x(active)} y={height / 2} width={width} title={t(`${month((active % 12) + 1, "long")} do ${Math.floor(active / 12) + 1}º ano`, `${month((active % 12) + 1, "long")} of year ${Math.floor(active / 12) + 1}`)}
          figure={shown.a && shown.b ? percent(Math.round(100 * (shown.b / shown.a - 1)), true) : money(shown.b ?? shown.a)}
          unit={shown.a && shown.b ? t(`${presidentOf(b.first)} contra ${presidentOf(a.first)}`, `${presidentOf(b.first)} against ${presidentOf(a.first)}`) : undefined}
          details={[
            shown.b !== undefined && { name: `${presidentOf(b.first)}, ${when(b.first, active)}`, value: compact(shown.b), color: LATER, strong: true },
            shown.a !== undefined && { name: `${presidentOf(a.first)}, ${when(a.first, active)}`, value: compact(shown.a), color: EARLIER },
          ]}
        />
      )}
    </div>
  );
}

/** Each category travels from one term to the other. */
function Changes({ rows, a, b }: { rows: { key: string; name: string; a: number; b: number }[]; a: string; b: string }) {
  const { compact, percent } = useSettings();
  const p = useEntrance(1800, 300);
  const values = useTween(rows.flatMap((r) => [r.a, r.b]), { from: rows.flatMap((r) => [r.a, r.a]), duration: 900 });
  const largest = Math.max(...rows.flatMap((r) => [r.a, r.b]));
  const place = (v: number) => `${(97 * v) / largest + 1}%`;
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-x-5"><Key color={EARLIER} shape="dot">{a}</Key><Key color={LATER} shape="dot">{b}</Key></div>
      <ul className="flex min-h-0 flex-1 flex-col">
        {rows.map((r, i) => {
          const q = turn(p, i, rows.length, 0.5), from = values[i * 2], to = from + (values[i * 2 + 1] - from) * q;
          return (
            <li key={r.key} data-hint={`${r.name}: ${compact(r.a)} → ${compact(r.b)}|${r.a ? percent(Math.round(100 * (r.b / r.a - 1)), true) : compact(r.b)}`} className="flex min-h-[calc(34*var(--u))] flex-1 flex-col justify-center gap-[calc(9*var(--u))] text-[length:calc(13*var(--u))] leading-none">
              <span className="flex justify-between gap-3"><span className="truncate py-0.5">{r.name}</span><span className="shrink-0 font-medium">{r.b >= r.a ? "+" : "−"}{compact(Math.abs(r.b - r.a))}</span></span>
              <span className="relative h-px bg-line">
                <span className="absolute -top-px h-[3px]" style={{ left: place(Math.min(from, to)), width: `${(97 * Math.abs(to - from)) / largest}%`, background: to >= from ? `linear-gradient(90deg, transparent, ${LATER})` : `linear-gradient(270deg, transparent, ${LATER})` }} />
                <span className="absolute top-1/2 size-[calc(8*var(--u))] -translate-1/2 rounded-full" style={{ left: place(from), background: EARLIER }} />
                <span className="absolute top-1/2 size-[calc(10*var(--u))] -translate-1/2 rounded-full border-2 border-surface" style={{ left: place(to), background: LATER }} />
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

