"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useState } from "react";
import { isElectionYear, median, type Month, type Overview, type Pandemic } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { turn, useEntrance, useTween } from "./motion";
import { Segmented } from "./controls";
import { Fade, Key, Panel, Tooltip, useScale, useSize } from "./ui";

const RAMP = [1, 2, 3, 4, 5, 6].map((step) => `var(--color-ramp-${step})`);
type View = "timeline" | "cycle" | "pandemic" | "calendar";
type Point = Month & { value: number };

export function History({ data }: { data: Overview }) {
  const { t, real, money, month, compact, percent } = useSettings();
  const pandemic = data.pandemic;
  const [view, setView] = useState<View>("timeline");
  const [lastYear, lastMonth] = data.lastComplete;
  const points: Point[] = data.monthly
    .filter((p) => p.y < lastYear || (p.y === lastYear && p.m <= lastMonth))
    .map((p) => ({ ...p, value: real ? p.r : p.v }));

  const titles: Record<View, [string, string]> = {
    timeline: [
      t("Gasto mensal da Câmara desde 2009", "Monthly spending by the Chamber since 2009"),
      t("As faixas marcam a pandemia e os meses de julho a setembro em ano de eleição geral.", "Bands mark the pandemic and July to September of general-election years."),
    ],
    cycle: [
      t("Em ano de eleição, o gasto despenca antes da votação", "In election years, spending plunges before the vote"),
      t("Cada linha é um ano. 100 é a média de março a maio daquele ano.", "Each line is a year. 100 is that year's March–May average."),
    ],
    pandemic: [
      t(
        `A pandemia tirou cerca de ${compact(-pandemic.gap)} do gasto de ${pandemic.year}`,
        `The pandemic took about ${compact(-pandemic.gap)} off spending in ${pandemic.year}`,
      ),
      t(
        `De março a dezembro, o gasto ficou ${percent(-pandemic.gapPercent)} abaixo do que o modelo esperava em fevereiro. Em quatro anos comuns, o gasto ficou entre ${percent(pandemic.ordinary[0], true)} e ${percent(pandemic.ordinary[1], true)} do esperado. Valores da época.`,
        `From March to December, spending was ${percent(-pandemic.gapPercent)} below what the model expected in February. In four ordinary years, it was between ${percent(pandemic.ordinary[0], true)} and ${percent(pandemic.ordinary[1], true)} from the estimate. Original prices.`,
      ),
    ],
    calendar: [
      t("Dezoito anos de gasto, mês a mês", "Eighteen years of spending, month by month"),
      t("Quanto mais claro, maior o gasto. Os anos em negrito tiveram eleição geral.", "Brighter means more spending. Years in bold had a general election."),
    ],
  };

  return (
    <Panel
      className="lg:col-span-12"
      title={titles[view][0]}
      note={titles[view][1]}
      actions={
        <Segmented<View>
          label={t("Visualização", "View")}
          value={view}
          onChange={setView}
          options={[
            ["timeline", t("Linha do tempo", "Timeline")],
            ["cycle", t("Ciclo eleitoral", "Election cycle")],
            ["pandemic", t("Pandemia", "Pandemic")],
            ["calendar", t("Calendário", "Calendar")],
          ]}
        />
      }
      table={view === "pandemic" ? {
        head: [t("Mês", "Month"), t("Gasto", "Spending"), t("Esperado sem a pandemia", "Expected without the pandemic")],
        rows: pandemic.months.map((p) => [`${month(p.m)} ${pandemic.year}`, money(p.v), p.expected === null ? "" : money(p.expected)]),
        values: pandemic.months.map((p) => p.v),
      } : {
        head: [t("Mês", "Month"), t("Gasto", "Spending")],
        rows: [...points].reverse().map((p) => [`${month(p.m)} ${p.y}`, money(p.value)]),
        values: [...points].reverse().map((p) => p.value),
      }}
    >
      {view === "timeline" && <Timeline points={points} />}
      {view === "cycle" && <Cycle points={points} current={lastYear} />}
      {view === "pandemic" && <PandemicYear data={pandemic} />}
      {view === "calendar" && <Calendar points={points} />}
      <p className="sr-only">{t("Último mês", "Latest month")}: {compact(points[points.length - 1].value)}</p>
    </Panel>
  );
}

/** The light walks through the months, and the view pulls back as time passes. */
function Timeline({ points }: { points: Point[] }) {
  const { t, money, compact, month, percent } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([1100, 280]);
  const k = useScale();
  const [active, setActive] = useState<number | null>(null);
  const p = useEntrance(4200, 250);
  const goal = points.map((q) => q.value);
  const values = useTween(goal, { from: goal, ease: "inOut", duration: 1100 });
  const last = points.length - 1;
  const head = p * last, whole = Math.floor(head), done = p === 1;
  const left = 62 * k, right = (width < 600 ? 14 : 104) * k, top = 32 * k, bottom = 26 * k;
  const x = scaleLinear([0, Math.max(30, head)], [left, width - right]);
  const y = scaleLinear([0, Math.max(...values) * 1.06], [height - bottom, top]);
  const at = (list: number[], i: number) => { const a = Math.floor(i), b = Math.min(a + 1, list.length - 1); return list[a] + (list[b] - list[a]) * (i - a); };
  // Twelve months take out the calendar, so this line is the trend.
  const trend = values.map((_, i) => { const from = Math.max(0, i - 11); return values.slice(from, i + 1).reduce((sum, v) => sum + v, 0) / (i - from + 1); });
  const until = (list: number[], first = 0) => [
    ...list.slice(first, whole + 1).map((v, i) => [i + first, v] as [number, number]),
    ...(head > whole && whole >= first ? [[head, at(list, head)] as [number, number]] : []),
  ];
  const path = line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1])).curve(curveMonotoneX);
  const under = area<[number, number]>().x((d) => x(d[0])).y0(y(0)).y1((d) => y(d[1])).curve(curveMonotoneX);
  const months = until(values);
  const labelEvery = width < 600 ? 4 : 1;
  const peak = goal.indexOf(Math.max(...goal));
  const move = (delta: number) => setActive((i) => Math.min(last, Math.max(0, (i ?? last) + delta)));
  const bands = points.flatMap((q, i) => [
    ...(q.m === 7 && isElectionYear(q.y) ? [{ from: i, to: Math.min(i + 2, last), text: width < 700 ? String(q.y) : `${t("Eleição", "Election")} ${q.y}`, color: "var(--color-ink)" }] : []),
    ...(q.y === 2020 && q.m === 3 ? [{ from: i, to: i + 9, text: width < 700 ? "" : t("Pandemia", "Pandemic"), color: "var(--color-second)" }] : []),
  ]);

  return (
    <>
      <div className="mb-1 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-accent)">{t("Gasto do mês", "Month's spending")}</Key>
        <Key color="var(--color-ink)">{t("Média dos últimos 12 meses", "Average of the last 12 months")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg
          width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y"
          aria-label={t("Gasto por mês. Use as setas para percorrer os meses.", "Spending by month. Use the arrow keys to move between months.")}
          onPointerMove={(e) => { if (done) setActive(Math.round(Math.min(last, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left))))); }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); }}
        >
          <defs>
            <Fade id="months" color="#cf8a26" from={0.34} />
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={5 * k} /></filter>
          </defs>
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={tick ? "var(--color-grid)" : "var(--color-faint)"} />
              <text x={left - 10 * k} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
            </g>
          ))}
          {bands.filter((band) => head > band.from).map((band) => {
            const from = x(band.from - 0.5), size = Math.max(0, x(Math.min(band.to + 0.5, head)) - from), shown = Math.min(1, (head - band.from) / 2);
            return (
              <g key={band.from} opacity={shown}>
                <rect x={from} y={top} width={size} height={height - top - bottom} fill={band.color} opacity={0.06} />
                <line x1={from} x2={from + size} y1={top} y2={top} stroke={band.color} strokeWidth={2} opacity={0.7} />
                <text x={from + size / 2} y={top - 10 * k} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{band.text}</text>
              </g>
            );
          })}
          {points.map((q, i) => q.m === 1 && (q.y - 2010) % labelEvery === 0 && i <= Math.max(30, head) && (
            <text key={q.y} x={x(i)} y={height - 7} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{q.y}</text>
          ))}
          <path d={under(months) ?? ""} fill="url(#months)" />
          <path d={path(months) ?? ""} fill="none" stroke="var(--color-accent)" strokeWidth={1.6 * k} strokeLinejoin="round" opacity={0.95} />
          <path d={path(until(trend, 11)) ?? ""} fill="none" stroke="var(--color-surface)" strokeWidth={7 * k} strokeLinejoin="round" opacity={0.6} />
          <path d={path(until(trend, 11)) ?? ""} fill="none" stroke="var(--color-ink)" strokeWidth={2.5 * k} strokeLinejoin="round" strokeLinecap="round" />
          {!done && (
            <g>
              <line x1={x(head)} x2={x(head)} y1={top} y2={y(0)} stroke="var(--color-light)" opacity={0.25} />
              <circle cx={x(head)} cy={y(at(values, head))} r={11 * k} fill="var(--color-light)" filter="url(#glow)" />
              <circle cx={x(head)} cy={y(at(values, head))} r={4 * k} fill="#fff3d6" />
              {width >= 600 && (
                <text x={x(head) + 16 * k} y={y(at(values, head)) + 5 * k} className="fill-ink text-[length:calc(15*var(--u))] font-semibold">
                  {compact(values[whole])}<tspan x={x(head) + 16 * k} dy="1.35em" className="fill-muted text-[length:calc(12*var(--u))] font-normal">{month(points[whole].m)} {points[whole].y}</tspan>
                </text>
              )}
            </g>
          )}
          {done && (
            <g className="rise">
              <circle cx={x(last)} cy={y(trend[last])} r={4.5 * k} fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={2} />
              {width >= 600 && (
                <text x={x(last) + 12 * k} y={y(trend[last]) - 2} className="fill-ink text-[length:calc(14*var(--u))] font-semibold">
                  {compact(trend[last])}<tspan x={x(last) + 12 * k} dy="1.35em" className="fill-muted text-[length:calc(12*var(--u))] font-normal">{t("em média", "on average")}</tspan>
                </text>
              )}
              {active === null && (
                <>
                  <circle cx={x(peak)} cy={y(values[peak])} r={4 * k} fill="var(--color-light)" stroke="var(--color-surface)" strokeWidth={2} />
                  <text x={x(peak) - 10 * k} y={y(values[peak]) + 4 * k} textAnchor="end" className="fill-ink text-[length:calc(13*var(--u))] font-semibold" stroke="var(--color-surface)" strokeWidth={4} paintOrder="stroke">{compact(values[peak])}</text>
                </>
              )}
              {active !== null && (
                <>
                  <line x1={x(active)} x2={x(active)} y1={top} y2={y(0)} stroke="var(--color-muted)" />
                  <circle cx={x(active)} cy={y(values[active])} r={5 * k} fill="var(--color-light)" stroke="var(--color-surface)" strokeWidth={2} />
                </>
              )}
            </g>
          )}
        </svg>
        {done && active !== null && (
          <Tooltip
            x={x(active)} y={height / 2} width={width} title={`${month(points[active].m, "long")} ${points[active].y}`} figure={money(points[active].value)}
            details={active < 11 ? [] : [
              { name: t("Média de 12 meses", "12-month average"), value: compact(trend[active]), color: "var(--color-ink)" },
              active >= 12 && { name: t("Contra um ano antes", "Against a year earlier"), value: percent(100 * (points[active].value / points[active - 12].value - 1), true) },
            ]}
          />
        )}
      </div>
    </>
  );
}

function Cycle({ points, current }: { points: Point[]; current: number }) {
  const { t, number, month } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([1100, 280]);
  const [active, setActive] = useState<number | null>(null);
  const k = useScale();
  const left = 40 * k, right = (width < 600 ? 14 : 134) * k, top = 12 * k, bottom = 28 * k;

  const byYear = new Map<number, number[]>();
  for (const p of points) byYear.set(p.y, [...(byYear.get(p.y) ?? []), p.value]);
  const indexed = [...byYear]
    .filter(([year]) => year > 2009) // The data starts in the middle of 2009.
    .map(([year, values]) => {
      const base = (values[2] + values[3] + values[4]) / 3;
      return { year, values: values.map((v) => (100 * v) / base) };
    });
  const elections = indexed.filter((s) => isElectionYear(s.year));
  const others = indexed.filter((s) => !isElectionYear(s.year));
  const typical = Array.from({ length: 12 }, (_, i) => median(others.map((s) => s.values[i])));

  const everything = [...elections.flatMap((s) => s.values), ...typical];
  const x = scaleLinear([0, 11], [left, width - right]);
  const y = scaleLinear([0, Math.max(...everything)], [height - bottom, top]).nice(4);
  const path = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX);
  const now = elections.find((s) => s.year === current);
  const past = elections.filter((s) => s.year !== current);
  const p = useEntrance(3000, 200, "linear");
  const reach = (from: number, to: number) => width * turn((p - from) / (to - from), 0, 1, 1, "inOut");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        {now && <Key color="var(--color-light)">{current}</Key>}
        <Key color="#58626a">{t("Eleições anteriores", "Previous elections")} ({past.map((s) => s.year).join(", ")})</Key>
        <Key color="var(--color-second)">{t("Ano típico sem eleição geral (mediana)", "Typical year without a general election (median)")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg
          width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y"
          aria-label={t("Gasto por mês em anos eleitorais, em índice", "Indexed monthly spending in election years")}
          onPointerMove={(e) => setActive(Math.round(Math.min(11, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? 11) - 1));
            if (e.key === "ArrowRight") setActive((i) => Math.min(11, (i ?? -1) + 1));
          }}
        >
          <defs>
            <clipPath id="cycle-past"><rect width={reach(0, 0.5)} height={height} /></clipPath>
            <clipPath id="cycle-typical"><rect width={reach(0.25, 0.7)} height={height} /></clipPath>
            <clipPath id="cycle-now"><rect width={reach(0.55, 1)} height={height} /></clipPath>
            <filter id="cycle-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={6 * k} /></filter>
          </defs>
          <rect x={x(5.5)} y={top} width={x(8.5) - x(5.5)} height={height - top - bottom} fill="var(--color-band)" />
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{number(tick)}</text>
            </g>
          ))}
          {typical.map((_, i) => (width >= 600 || i % 2 === 0) && (
            <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{month(i + 1)}</text>
          ))}
          <g clipPath="url(#cycle-past)">{past.map((s) => <path key={s.year} d={path(s.values)!} fill="none" stroke="#58626a" strokeWidth={1.5} />)}</g>
          <path d={path(typical)!} clipPath="url(#cycle-typical)" fill="none" stroke="var(--color-second)" strokeWidth={2.5 * k} />
          {now && (
            <g clipPath="url(#cycle-now)">
              <path d={path(now.values)!} fill="none" stroke="var(--color-light)" strokeWidth={5 * k} opacity={0.5} filter="url(#cycle-glow)" />
              <path d={path(now.values)!} fill="none" stroke="var(--color-light)" strokeWidth={3.5 * k} strokeLinecap="round" />
            </g>
          )}
          {now && p === 1 && (
            <g className="rise">
              <circle cx={x(now.values.length - 1)} cy={y(now.values[now.values.length - 1])} r={5} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
              <text x={x(now.values.length - 1)} y={y(now.values[now.values.length - 1]) + 22} textAnchor="middle" className="fill-ink text-[length:calc(13*var(--u))] font-semibold">
                {current}: {number(Math.round(now.values[now.values.length - 1]))}
              </text>
            </g>
          )}
          {width >= 600 && p > 0.7 && (
            <text x={x(11) + 10} y={y(typical[11]) + 4} className="rise fill-ink text-[length:calc(12*var(--u))]">{t("Ano típico", "Typical year")}: {number(Math.round(typical[11]))}</text>
          )}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={height - bottom} stroke="var(--color-muted)" />}
        </svg>
        {active !== null && (
          <Tooltip
            x={x(active)} y={height / 2} width={width} title={month(active + 1, "long")}
            figure={number(Math.round((now?.values[active] ?? typical[active])))} unit={now?.values[active] === undefined ? t("em um ano típico", "in a typical year") : t(`em ${current}`, `in ${current}`)}
            details={[
              ...[...past].reverse().map((s) => ({ name: String(s.year), value: number(Math.round(s.values[active])), color: "#58626a" })),
              { name: t("Ano típico", "Typical year"), value: number(Math.round(typical[active])), color: "var(--color-second)", strong: true },
            ]}
          />
        )}
      </div>
    </div>
  );
}

function PandemicYear({ data }: { data: Pandemic }) {
  const { t, money, compact, month, percent } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([1100, 280]);
  const [active, setActive] = useState<number | null>(null);
  const k = useScale();
  const left = 62 * k, right = 24 * k, top = 12 * k, bottom = 28 * k;
  const { months } = data;
  const drawn = useEntrance(1700, 200), opened = useEntrance(1500, 1700);
  type Row = Pandemic["months"][number];
  const x = scaleLinear([0, 11], [left, width - right]);
  const y = scaleLinear([0, Math.max(...months.map((p) => Math.max(p.v, p.expected ?? 0)))], [height - bottom, top]).nice(4);
  // Both lines start from February, the last month that the model knew.
  const expected = months.filter((p) => p.m >= 2).map((p) => ({ ...p, expected: p.v + ((p.expected ?? p.v) - p.v) * opened }));
  const actual = line<Row>().x((p) => x(p.m - 1)).y((p) => y(p.v)).curve(curveMonotoneX);
  const guess = line<Row>().x((p) => x(p.m - 1)).y((p) => y(p.expected!)).curve(curveMonotoneX);
  const between = area<Row>().x((p) => x(p.m - 1)).y0((p) => y(p.v)).y1((p) => y(p.expected!)).curve(curveMonotoneX);
  const shown = active === null ? null : months[active];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-light)">{t("Gasto real", "Actual spending")}</Key>
        <Key color="var(--color-second)">{t("Esperado sem a pandemia", "Expected without the pandemic")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg
          width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y"
          aria-label={t("Gasto real e esperado em 2020, por mês", "Actual and expected spending in 2020, by month")}
          onPointerMove={(e) => setActive(Math.round(Math.min(11, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? 12) - 1));
            if (e.key === "ArrowRight") setActive((i) => Math.min(11, (i ?? -1) + 1));
          }}
        >
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
            </g>
          ))}
          {months.map((p) => (width >= 600 || p.m % 2 === 1) && (
            <text key={p.m} x={x(p.m - 1)} y={height - 8} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{month(p.m)}</text>
          ))}
          <defs>
            <Fade id="gap" color="#a7b4b9" from={0.4} />
            <clipPath id="actual"><rect width={drawn * width} height={height} /></clipPath>
          </defs>
          <path d={between(expected)!} fill="url(#gap)" />
          <path d={guess(expected)!} fill="none" stroke="var(--color-second)" strokeWidth={2.5 * k} strokeDasharray="6 4" opacity={opened} />
          <path d={actual(months)!} clipPath="url(#actual)" fill="none" stroke="var(--color-light)" strokeWidth={3 * k} strokeLinejoin="round" />
          {shown && (
            <g>
              <line x1={x(shown.m - 1)} x2={x(shown.m - 1)} y1={top} y2={height - bottom} stroke="var(--color-muted)" />
              {shown.expected !== null && <circle cx={x(shown.m - 1)} cy={y(shown.expected)} r={5} fill="var(--color-second)" stroke="var(--color-surface)" strokeWidth={2} />}
              <circle cx={x(shown.m - 1)} cy={y(shown.v)} r={5} fill="var(--color-accent)" stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {shown && (
          <Tooltip
            x={x(shown.m - 1)} y={height / 2} width={width} title={`${month(shown.m, "long")} ${data.year}`} figure={money(shown.v)}
            details={shown.expected === null ? [] : [
              { name: t("Esperado sem a pandemia", "Expected without the pandemic"), value: compact(shown.expected), color: "var(--color-second)" },
              { name: t("Diferença", "Difference"), value: percent(100 * (shown.v / shown.expected - 1), true) },
            ]}
          />
        )}
      </div>
    </div>
  );
}

function Calendar({ points }: { points: Point[] }) {
  const { t, money, compact, month } = useSettings();
  const [active, setActive] = useState<Point | null>(null);
  const years = [...new Set(points.map((p) => p.y))];
  // Equal-sized groups, so that a few extreme months do not wash out the rest.
  const sorted = points.map((p) => p.value).sort((a, b) => a - b);
  const limits = RAMP.slice(1).map((_, i) => sorted[Math.floor((sorted.length * (i + 1)) / RAMP.length)]);
  const color = (value: number) => RAMP[limits.filter((limit) => value >= limit).length];
  const lookup = new Map(points.map((p) => [`${p.y}-${p.m}`, p]));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-[300px] flex-1 grid-cols-[40px_repeat(12,minmax(0,1fr))] gap-[2px]" onPointerLeave={() => setActive(null)}>
        <span />
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="pb-1 text-center text-[length:calc(12*var(--u))] text-muted max-sm:text-[length:calc(10*var(--u))]">{month(i + 1)}</span>
        ))}
        {years.map((year) => (
          <div key={year} className="contents">
            <span className={`self-center text-[length:calc(12*var(--u))] leading-none ${isElectionYear(year) ? "font-bold text-ink" : "text-muted"}`}>{year}</span>
            {Array.from({ length: 12 }, (_, i) => {
              const point = lookup.get(`${year}-${i + 1}`);
              return point ? (
                <span
                  key={i}
                  data-hint={`${month(i + 1, "long")} ${year}|${money(point.value)}`}
                  onPointerEnter={() => setActive(point)}
                  className="cell rounded-[2px] transition-colors duration-700 hover:outline-2 hover:outline-ink"
                  style={{ background: color(point.value), animationDelay: `${((year - years[0]) * 12 + i) * 9}ms` }}
                />
              ) : <span key={i} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex min-h-6 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[length:calc(13*var(--u))] text-muted">
        <span>{active
          ? <><strong className="font-semibold text-ink">{money(active.value)}</strong> · {month(active.m, "long")} {active.y}</>
          : t("Passe o mouse em um mês para ver o valor.", "Hover a month to see its value.")}</span>
        <span className="flex items-center gap-2">
          {t("até", "up to")} {compact(limits[0])}
          <span className="flex gap-[2px]">{RAMP.map((c) => <span key={c} className="h-2.5 w-5 rounded-[2px]" style={{ background: c }} />)}</span>
          {compact(limits[limits.length - 1])} {t("ou mais", "or more")}
        </span>
      </div>
    </div>
  );
}
