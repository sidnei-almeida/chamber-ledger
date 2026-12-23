"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useState } from "react";
import type { Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { turn, useEntrance } from "./motion";
import { Fade, Key, Panel, Tooltip, useScale, useSize } from "./ui";

export function CeilingUse({ data }: { data: Overview }) {
  const { t, percent, number } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([660, 280]);
  const [active, setActive] = useState<number | null>(null);
  const { years } = data.ceiling;
  const latest = years[years.length - 1];
  const k = useScale();
  // Every year starts pressed against the ceiling and sinks to what was really used.
  const p = useEntrance(2400, 300, "linear"), opened = useEntrance(1200, 1700);
  const left = 50 * k, right = 30 * k, top = 34 * k, bottom = 26 * k;
  const x = scaleLinear([0, years.length - 1], [left + 14 * k, width - right]);
  const y = scaleLinear([Math.min(...years.map((d) => d.low)) - 4, 102], [height - bottom, top]);
  const now = years.map((d, i) => {
    const median = 100 + (d.median - 100) * turn(p, i, years.length, 0.45, "inOut");
    return { ...d, median, low: median + (d.low - d.median) * opened, high: median + (d.high - d.median) * opened };
  });
  type Row = (typeof years)[number];
  const band = area<Row>().x((_, i) => x(i)).y0((d) => y(d.low)).y1((d) => y(d.high)).curve(curveMonotoneX);
  const middle = line<Row>().x((_, i) => x(i)).y((d) => y(d.median)).curve(curveMonotoneX);
  const worst = years.reduce((low, d) => (d.median < low.median ? d : low));
  const shown = active === null ? null : years[active];

  return (
    <Panel
      className="lg:col-span-7"
      title={t(`Em ${latest.y}, o deputado típico usou ${percent(latest.median)} do teto`, `In ${latest.y}, the typical deputy used ${percent(latest.median)} of the ceiling`)}
      note={t(
        "Cada estado tem um limite mensal. O que sobra acumula durante o ano e se perde em 31 de dezembro.",
        "Each state has a monthly limit. Unspent money adds up during the year and is lost on 31 December.",
      )}
      about={t(
          "Só deputados que ficaram o ano inteiro. Passar de 100% é possível: há passagens e adicionais de liderança fora do teto do estado, e o excesso é descontado do salário.",
          "Only deputies in office all year. Going over 100% is possible: some air tickets and leadership allowances sit outside the state's ceiling, and any excess is taken from the deputy's salary.",
        )}
      table={{
        head: [t("Ano", "Year"), t("Mediana", "Median"), t("Metade central", "Middle half"), t("Usaram 90% ou mais", "Used 90% or more")],
        rows: [...years].reverse().map((d) => [d.y, percent(d.median), `${number(d.low)}–${percent(d.high)}`, percent(d.above90)]),
        values: [...years].reverse().map((d) => d.median),
      }}
    >
      <div className="mb-1 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-light)">{t("Deputado típico (mediana)", "Typical deputy (median)")}</Key>
        <Key color="#6b4c18" shape="box">{t("Metade central dos deputados", "Middle half of deputies")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg
          width={width} height={height} role="img" tabIndex={0} className="absolute inset-0 block touch-pan-y" aria-label={t("Parte do teto usada por ano. Use as setas para percorrer os anos.", "Share of the ceiling used each year. Use the arrow keys to move between years.")}
          onPointerMove={(e) => setActive(Math.round(Math.min(years.length - 1, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
          onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? years.length) - 1));
            if (e.key === "ArrowRight") setActive((i) => Math.min(years.length - 1, (i ?? -1) + 1));
          }}
        >
          <defs>
            <Fade id="half" color="#cf8a26" from={0.5} />
            <filter id="ceiling-glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation={6 * k} /></filter>
          </defs>
          {[60, 80].map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10 * k} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{tick}%</text>
            </g>
          ))}
          <line x1={left} x2={left + (width - left) * Math.min(1, p * 3)} y1={y(100)} y2={y(100)} stroke="var(--color-ink)" strokeWidth={1.5} />
          <text x={left - 10 * k} y={y(100) + 4} textAnchor="end" className="fill-ink text-[length:calc(12*var(--u))] font-semibold">{t("Teto", "Ceiling")}</text>
          <path d={band(now)!} fill="url(#half)" />
          <path d={middle(now)!} fill="none" stroke="var(--color-light)" strokeWidth={4 * k} opacity={0.45} filter="url(#ceiling-glow)" />
          <path d={middle(now)!} fill="none" stroke="var(--color-light)" strokeWidth={2.5 * k} strokeLinejoin="round" />
          {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={height - bottom} stroke="var(--color-muted)" />}
          {years.map((d, i) => (
            <g key={d.y}>
              <circle cx={x(i)} cy={y(now[i].median)} r={(active === i ? 5.5 : 3.5) * k} fill="var(--color-light)" stroke="var(--color-surface)" strokeWidth={2} />
              {active === null && (d === latest || d === worst) && (
                <text x={x(i)} y={y(now[i].median) + (d === worst ? 22 : -14) * k} textAnchor="middle" className="fill-ink text-[length:calc(14*var(--u))] font-semibold" stroke="var(--color-surface)" strokeWidth={4} paintOrder="stroke">{percent(now[i].median)}</text>
              )}
              {(width > 560 || (years.length - 1 - i) % 3 === 0) && <text x={x(i)} y={height - 7} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{d.y}</text>}
            </g>
          ))}
        </svg>
        {shown && (
          <Tooltip
            x={x(active!)} y={height / 2} width={width} title={String(shown.y)} figure={percent(shown.median)} unit={t("do teto", "of the ceiling")}
            details={[
              { name: t("Metade central", "Middle half"), value: `${number(shown.low)}–${percent(shown.high)}`, color: "#8a662a" },
              { name: t("Usaram 90% ou mais", "Used 90% or more"), value: `${percent(shown.above90)} ${t("deles", "of them")}` },
            ]}
          />
        )}
      </div>
    </Panel>
  );
}

/** Both kinds of spending leave March–May together; publicity then falls to the floor. */
export function PublicityBan({ data }: { data: Overview }) {
  const { t, percent } = useSettings();
  const { elections } = data.ceiling;
  const [ref, width, height] = useSize<HTMLDivElement>([500, 260]);
  const k = useScale();
  const p = useEntrance(2600, 500, "linear");
  const top = 14 * k, bottom = 30 * k;
  const step = (width - 10 * k) / elections.length, dot = Math.min(6 * k, step / 12);
  const y = scaleLinear([0, 100], [height - bottom, top]);
  return (
    <Panel
      className="lg:col-span-5"
      title={t("Antes da eleição, a divulgação some", "Before an election, publicity disappears")}
      note={t(
        "Cada linha vai do gasto de março a maio ao de julho a setembro, quando candidatos não podem usar a cota com divulgação.",
        "Each line goes from spending in March–May to spending in July–September, when candidates cannot use the allowance for publicity.",
      )}
      table={{
        head: [t("Eleição", "Election"), t("Divulgação", "Publicity"), t("Outros gastos", "Other spending")],
        rows: elections.map((e) => [e.y, percent(e.publicity), percent(e.rest)]),
      }}
    >
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-second)">{t("Divulgação", "Publicity")}</Key>
        <Key color="var(--color-light)">{t("Outros gastos", "Other spending")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg width={width} height={height} className="absolute inset-0 block" role="img" aria-label={elections.map((e) => `${e.y}: ${t("divulgação", "publicity")} ${percent(e.publicity)}, ${t("outros", "other")} ${percent(e.rest)}`).join("; ")}>
          <defs><Fade id="kept" color="#cf8a26" from={0.38} /><Fade id="lost" color="#0c0e10" from={0.75} /></defs>
          <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="var(--color-faint)" />
          {elections.map((e, i) => {
            const from = i * step + dot + 1, end = from + step * 0.44;
            return (
              <g key={e.y}>
                {([["rest", "var(--color-light)", "url(#kept)", "out"], ["publicity", "var(--color-second)", "url(#lost)", "inOut"]] as const).map(([key, color, fill, ease]) => {
                  const go = turn(p, i, elections.length, 0.5, ease), x = from + (end - from) * turn(p, i, elections.length, 0.5, "inOut"), value = 100 + e[key] * go;
                  return (
                    <g key={key}>
                      <path d={`M${from},${y(100)}L${x},${y(value)}V${y(0)}H${from}Z`} fill={fill} />
                      <line x1={from} y1={y(100)} x2={x} y2={y(value)} stroke={color} strokeWidth={2.5 * k} />
                      <circle cx={x} cy={y(value)} r={dot} fill={color} stroke="var(--color-surface)" strokeWidth={2} />
                      <text x={x + dot + 5 * k} y={y(value) + (key === "publicity" ? -3 : 4) * k} opacity={Math.min(1, go * 2)} stroke="var(--color-surface)" strokeWidth={4} paintOrder="stroke" className={`fill-ink font-semibold ${step < 100 ? "text-[length:calc(11.5*var(--u))]" : "text-[length:calc(14*var(--u))]"}`}>{percent(Math.round(e[key] * go))}</text>
                    </g>
                  );
                })}
                <circle cx={from} cy={y(100)} r={dot} fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={2} />
                <text x={(from + end) / 2} y={height - 7} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{e.y}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </Panel>
  );
}
