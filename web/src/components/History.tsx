"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useState } from "react";
import { isElectionYear, median, type Month, type Overview, type Pandemic } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Key, Panel, Segmented, Tooltip, useWidth } from "./ui";

const HEIGHT = 340;
const RAMP = ["#e6f0ea", "#b9d6c6", "#8dbda1", "#62a582", "#368a61", "#146b45", "#0a4a30"];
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
      t("As faixas marcam a pandemia e o período de julho a setembro dos anos de eleição geral.", "Shaded bands mark the pandemic and July to September of general-election years."),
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
      t("Quanto mais escuro, maior o gasto. Os anos em negrito tiveram eleição geral.", "Darker means more spending. Years in bold had a general election."),
    ],
  };

  return (
    <Panel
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
      } : {
        head: [t("Mês", "Month"), t("Gasto", "Spending")],
        rows: [...points].reverse().map((p) => [`${month(p.m)} ${p.y}`, money(p.value)]),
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

function Timeline({ points }: { points: Point[] }) {
  const { t, money, compact, month } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(1100);
  const [active, setActive] = useState<number | null>(null);
  const left = 62, right = 14, top = 26, bottom = 28;
  const x = scaleLinear([0, points.length - 1], [left, width - right]);
  const y = scaleLinear([0, Math.max(...points.map((p) => p.value))], [HEIGHT - bottom, top]).nice(4);
  const path = line<Point>().x((_, i) => x(i)).y((p) => y(p.value)).curve(curveMonotoneX);
  const wash = area<Point>().x((_, i) => x(i)).y0(y(0)).y1((p) => y(p.value)).curve(curveMonotoneX);
  const labelEvery = width < 600 ? 4 : 2;
  const peak = points.reduce((best, p, i) => (p.value > points[best].value ? i : best), 0);
  const step = (delta: number) => setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + delta)));

  return (
    <div ref={ref} className="relative">
      <svg
        width={width} height={HEIGHT} role="img" tabIndex={0} className="block touch-pan-y"
        aria-label={t("Gasto por mês. Use as setas para percorrer os meses.", "Spending by month. Use the arrow keys to move between months.")}
        onPointerMove={(e) => setActive(Math.round(Math.min(points.length - 1, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1); }}
      >
        {points.map((p, i) => p.m === 7 && isElectionYear(p.y) && (
          <g key={p.y}>
            <rect x={x(i - 0.5)} y={top} width={x(3) - x(0)} height={HEIGHT - top - bottom} fill="var(--color-band)" />
            <text x={Math.min(x(i + 1), width - (width < 600 ? 16 : 42))} y={16} textAnchor="middle" className="fill-muted text-[12px]">
              {width < 600 ? p.y : `${t("Eleição", "Election")} ${p.y}`}
            </text>
          </g>
        ))}
        {points.map((p, i) => p.y === 2020 && p.m === 3 && (
          <g key="pandemic">
            <rect x={x(i - 0.5)} y={top} width={x(10) - x(0)} height={HEIGHT - top - bottom} fill="var(--color-second)" opacity={0.1} />
            {width >= 600 && <text x={x(i + 4.5)} y={16} textAnchor="middle" className="fill-muted text-[12px]">{t("Pandemia", "Pandemic")}</text>}
          </g>
        ))}
        {y.ticks(4).map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
            <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px]">{compact(tick)}</text>
          </g>
        ))}
        {points.map((p, i) => p.m === 1 && (p.y - 2009) % labelEvery === 0 && (
          <text key={p.y} x={x(i)} y={HEIGHT - 8} className="fill-muted text-[12px]">{p.y}</text>
        ))}
        <path d={wash(points)!} fill="var(--color-accent)" opacity={0.1} />
        <path d={path(points)!} fill="none" stroke="var(--color-accent)" strokeWidth={width < 600 ? 1.5 : 2} strokeLinejoin="round" />
        {active === null ? (
          <g>
            <circle cx={x(peak)} cy={y(points[peak].value)} r={4} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
            <text x={x(peak) - 9} y={y(points[peak].value) + 4} textAnchor="end" className="fill-ink text-[12px] font-medium" stroke="white" strokeWidth={4} paintOrder="stroke">
              {compact(points[peak].value)}
            </text>
          </g>
        ) : (
          <g>
            <line x1={x(active)} x2={x(active)} y1={top} y2={HEIGHT - bottom} stroke="var(--color-muted)" />
            <circle cx={x(active)} cy={y(points[active].value)} r={5} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
          </g>
        )}
      </svg>
      {active !== null && (
        <Tooltip x={x(active)} y={HEIGHT / 2} width={width}>
          <strong className="block text-[15px] font-semibold">{money(points[active].value)}</strong>
          <span className="text-muted">{month(points[active].m, "long")} {points[active].y}</span>
        </Tooltip>
      )}
    </div>
  );
}

function Cycle({ points, current }: { points: Point[]; current: number }) {
  const { t, number, month } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(1100);
  const [active, setActive] = useState<number | null>(null);
  const left = 40, right = width < 600 ? 14 : 124, top = 12, bottom = 28;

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
  const y = scaleLinear([0, Math.max(...everything)], [HEIGHT - bottom, top]).nice(4);
  const path = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX);
  const now = elections.find((s) => s.year === current);
  const past = elections.filter((s) => s.year !== current);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {now && <Key color="var(--color-accent)">{current}</Key>}
        <Key color="#9aa8a0">{t("Eleições anteriores", "Previous elections")} ({past.map((s) => s.year).join(", ")})</Key>
        <Key color="var(--color-second)">{t("Ano típico sem eleição geral (mediana)", "Typical year without a general election (median)")}</Key>
      </div>
      <div ref={ref} className="relative">
        <svg
          width={width} height={HEIGHT} role="img" tabIndex={0} className="block touch-pan-y"
          aria-label={t("Gasto por mês em anos eleitorais, em índice", "Indexed monthly spending in election years")}
          onPointerMove={(e) => setActive(Math.round(Math.min(11, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? 11) - 1));
            if (e.key === "ArrowRight") setActive((i) => Math.min(11, (i ?? -1) + 1));
          }}
        >
          <rect x={x(5.5)} y={top} width={x(8.5) - x(5.5)} height={HEIGHT - top - bottom} fill="var(--color-band)" />
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px]">{number(tick)}</text>
            </g>
          ))}
          {typical.map((_, i) => (width >= 600 || i % 2 === 0) && (
            <text key={i} x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[12px]">{month(i + 1)}</text>
          ))}
          {past.map((s) => <path key={s.year} d={path(s.values)!} fill="none" stroke="#9aa8a0" strokeWidth={1.5} />)}
          <path d={path(typical)!} fill="none" stroke="var(--color-second)" strokeWidth={2} />
          {now && <path d={path(now.values)!} fill="none" stroke="var(--color-accent)" strokeWidth={3} strokeLinecap="round" />}
          {now && (
            <>
              <circle cx={x(now.values.length - 1)} cy={y(now.values[now.values.length - 1])} r={5} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
              <text x={x(now.values.length - 1)} y={y(now.values[now.values.length - 1]) + 22} textAnchor="middle" className="fill-ink text-[13px] font-semibold">
                {current}: {number(Math.round(now.values[now.values.length - 1]))}
              </text>
            </>
          )}
          {width >= 600 && (
            <text x={x(11) + 10} y={y(typical[11]) + 4} className="fill-ink text-[12px]">{t("Ano típico", "Typical year")}: {number(Math.round(typical[11]))}</text>
          )}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={HEIGHT - bottom} stroke="var(--color-muted)" />}
        </svg>
        {active !== null && (
          <Tooltip x={x(active)} y={HEIGHT / 2} width={width}>
            <span className="mb-1 block text-muted">{month(active + 1, "long")}</span>
            {[...elections].reverse().map((s) => s.values[active] !== undefined && (
              <span key={s.year} className="flex items-center gap-2">
                <span className="h-0.5 w-3" style={{ background: s === now ? "var(--color-accent)" : "#9aa8a0" }} />
                <strong className="w-8 font-semibold">{number(Math.round(s.values[active]))}</strong>
                <span className="text-muted">{s.year}</span>
              </span>
            ))}
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-3 bg-second" />
              <strong className="w-8 font-semibold">{number(Math.round(typical[active]))}</strong>
              <span className="text-muted">{t("ano típico", "typical year")}</span>
            </span>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

function PandemicYear({ data }: { data: Pandemic }) {
  const { t, money, compact, month, percent } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(1100);
  const [active, setActive] = useState<number | null>(null);
  const left = 62, right = 20, top = 12, bottom = 28;
  const { months } = data;
  type Row = Pandemic["months"][number];
  const x = scaleLinear([0, 11], [left, width - right]);
  const y = scaleLinear([0, Math.max(...months.map((p) => Math.max(p.v, p.expected ?? 0)))], [HEIGHT - bottom, top]).nice(4);
  // Both lines start from February, the last month that the model knew.
  const expected = months.filter((p) => p.m >= 2).map((p) => ({ ...p, expected: p.expected ?? p.v }));
  const actual = line<Row>().x((p) => x(p.m - 1)).y((p) => y(p.v));
  const guess = line<Row>().x((p) => x(p.m - 1)).y((p) => y(p.expected!));
  const between = area<Row>().x((p) => x(p.m - 1)).y0((p) => y(p.v)).y1((p) => y(p.expected!));
  const shown = active === null ? null : months[active];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5">
        <Key color="var(--color-accent)">{t("Gasto real", "Actual spending")}</Key>
        <Key color="var(--color-second)">{t("Esperado sem a pandemia", "Expected without the pandemic")}</Key>
      </div>
      <div ref={ref} className="relative">
        <svg
          width={width} height={HEIGHT} role="img" tabIndex={0} className="block touch-pan-y"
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
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px]">{compact(tick)}</text>
            </g>
          ))}
          {months.map((p) => (width >= 600 || p.m % 2 === 1) && (
            <text key={p.m} x={x(p.m - 1)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[12px]">{month(p.m)}</text>
          ))}
          <path d={between(expected)!} fill="var(--color-second)" opacity={0.1} />
          <path d={guess(expected)!} fill="none" stroke="var(--color-second)" strokeWidth={2} strokeDasharray="6 4" />
          <path d={actual(months)!} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" />
          {shown && (
            <g>
              <line x1={x(shown.m - 1)} x2={x(shown.m - 1)} y1={top} y2={HEIGHT - bottom} stroke="var(--color-muted)" />
              {shown.expected !== null && <circle cx={x(shown.m - 1)} cy={y(shown.expected)} r={5} fill="var(--color-second)" stroke="white" strokeWidth={2} />}
              <circle cx={x(shown.m - 1)} cy={y(shown.v)} r={5} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
            </g>
          )}
        </svg>
        {shown && (
          <Tooltip x={x(shown.m - 1)} y={HEIGHT / 2} width={width}>
            <span className="block text-muted">{month(shown.m, "long")} {data.year}</span>
            <strong className="block text-[15px] font-semibold">{money(shown.v)}</strong>
            {shown.expected !== null && (
              <span className="text-muted">
                {t("esperado", "expected")}: {money(shown.expected)}<br />
                {t("diferença", "difference")}: {percent(100 * (shown.v / shown.expected - 1), true)}
              </span>
            )}
          </Tooltip>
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
    <div>
      <div className="grid grid-cols-[40px_repeat(12,minmax(0,1fr))] gap-[2px]" onPointerLeave={() => setActive(null)}>
        <span />
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="pb-1 text-center text-[12px] text-muted max-sm:text-[10px]">{month(i + 1)}</span>
        ))}
        {years.map((year) => (
          <div key={year} className="contents">
            <span className={`text-[12px] leading-5 ${isElectionYear(year) ? "font-bold text-ink" : "text-muted"}`}>{year}</span>
            {Array.from({ length: 12 }, (_, i) => {
              const point = lookup.get(`${year}-${i + 1}`);
              return point ? (
                <span
                  key={i}
                  title={`${month(i + 1)} ${year}: ${money(point.value)}`}
                  onPointerEnter={() => setActive(point)}
                  className="h-5 rounded-[2px] hover:outline-2 hover:outline-ink"
                  style={{ background: color(point.value) }}
                />
              ) : <span key={i} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-4 flex min-h-6 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13px] text-muted">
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
