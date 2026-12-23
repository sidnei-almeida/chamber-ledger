"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useState } from "react";
import type { Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { turn, useEntrance } from "./motion";
import { Fade, Key, Panel, Tooltip, useScale, useSize } from "./ui";

export function Outlook({ data, brief = false }: { data: Overview; brief?: boolean }) {
  const { t, compact, money, month, number, percent } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([660, 280]);
  const [active, setActive] = useState<number | null>(null);
  const [year, last] = data.lastComplete;
  // The last nine complete months, whatever the year.
  const past = data.monthly.filter((p) => p.y < year || (p.y === year && p.m <= last)).slice(-9).map((p) => ({ y: p.y, m: p.m, value: p.v, forecast: null }));
  const future = data.forecast.map((f) => ({ y: f.y, m: f.m, value: f.v, forecast: f }));
  const bars = [...past, ...future];
  const k = useScale();
  // First what is known, then the forecast opens from its last point, then the invoices arrive.
  const drawn = useEntrance(1500, 250), opened = useEntrance(1300, 1500), arrived = useEntrance(1100, 2500);
  const id = brief ? "brief" : "full";
  const left = 58 * k, right = 16 * k, top = 12 * k, bottom = 26 * k;
  const x = scaleLinear([0, bars.length - 1], [left + 12 * k, width - right]);
  const y = scaleLinear([0, Math.max(...bars.map((b) => Math.max(b.value, b.forecast?.hi ?? 0, b.forecast?.received ?? 0)))], [height - bottom, top]).nice(4);
  const anchor = past.length - 1;
  type Step = { i: number; v: number; lo: number; hi: number };
  const known = past.map((b, i) => [i, b.value] as [number, number]);
  const fan: Step[] = [
    { i: anchor, v: past[anchor].value, lo: past[anchor].value, hi: past[anchor].value },
    ...data.forecast.map((f, i) => ({ i: anchor + 1 + i, v: f.v, lo: f.v + (f.lo - f.v) * opened, hi: f.v + (f.hi - f.v) * opened })),
  ];
  const solid = line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1])).curve(curveMonotoneX);
  const under = area<[number, number]>().x((d) => x(d[0])).y0(y(0)).y1((d) => y(d[1])).curve(curveMonotoneX);
  const guess = line<Step>().x((d) => x(d.i)).y((d) => y(d.v)).curve(curveMonotoneX);
  const range = area<Step>().x((d) => x(d.i)).y0((d) => y(d.lo)).y1((d) => y(d.hi)).curve(curveMonotoneX);
  const exceeded = data.forecast.filter((f) => f.received > f.hi);

  return (
    <Panel
      className={brief ? "" : "lg:col-span-7"}
      title={brief ? t("Próximos meses", "Next months") : t("O que esperar dos próximos meses", "What to expect in the next months")}
      {...{ [brief ? "about" : "note"]: t(
        `Previsão feita com dados até ${month(last, "long")}. Em milhões de reais, sem correção pela inflação.`,
        `Forecast made with data through ${month(last, "long")}. In millions of reais, not adjusted for inflation.`,
      ) }}
      table={{
        head: [t("Mês", "Month"), t("Gasto ou previsão", "Spending or forecast"), t("Faixa de 80%", "80% range"), t("Já recebido", "Received so far")],
        rows: bars.map((b) => [month(b.m), money(b.value), b.forecast ? `${compact(b.forecast.lo)} – ${compact(b.forecast.hi)}` : "", b.forecast ? money(b.forecast.received) : ""]),
        values: bars.map((b) => b.value),
      }}
    >
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-light)">{t("Gasto", "Spending")}</Key>
        <Key color="#5f4a26" shape="box">{t("Faixa prevista (80%)", "Forecast range (80%)")}</Key>
        <Key color="var(--color-second)" shape="dot">{t("Notas já recebidas", "Invoices received so far")}</Key>
      </div>
      <div ref={ref} className={`relative flex-1 ${brief ? "min-h-[105px]" : "min-h-[230px]"}`}>
        <svg width={width} height={height} className="absolute inset-0 block" role="group" aria-label={t("Gasto e previsão por mês", "Spending and forecast by month")} onPointerLeave={() => setActive(null)}>
          <defs>
            <Fade id={`known-${id}`} color="#cf8a26" from={0.4} />
            <clipPath id={`drawn-${id}`}><rect width={x(0) + (x(anchor) - x(0) + 4) * drawn} height={height} /></clipPath>
            <clipPath id={`ahead-${id}`}><rect x={x(anchor)} width={(width - x(anchor)) * opened} height={height} /></clipPath>
          </defs>
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width} y1={y(tick)} y2={y(tick)} stroke={tick ? "var(--color-grid)" : "var(--color-faint)"} />
              <text x={left - 10 * k} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
            </g>
          ))}
          <g clipPath={`url(#drawn-${id})`}>
            <path d={under(known)!} fill={`url(#known-${id})`} />
            <path d={solid(known)!} fill="none" stroke="var(--color-light)" strokeWidth={2.5 * k} strokeLinejoin="round" />
          </g>
          <g clipPath={`url(#ahead-${id})`}>
            <path d={range(fan)!} fill="var(--color-light)" opacity={0.24} />
            <path d={guess(fan)!} fill="none" stroke="var(--color-light)" strokeWidth={2.5 * k} strokeDasharray={`${2 * k} ${6 * k}`} strokeLinecap="round" />
          </g>
          {bars.map((b, i) => {
            const got = b.forecast ? b.forecast.received * turn(arrived, i - anchor - 1, data.forecast.length, 0.6) : 0;
            const visible = b.forecast ? opened : Math.min(1, Math.max(0, drawn * past.length - i));
            return (
              <g
                key={i} tabIndex={0} role="img" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                aria-label={`${month(b.m, "long")}: ${money(b.value)}`} className="outline-none"
              >
                <rect x={x(i) - (x(1) - x(0)) / 2} width={x(1) - x(0)} height={height} fill="transparent" />
                {active === i && <line x1={x(i)} x2={x(i)} y1={top} y2={y(0)} stroke="var(--color-muted)" />}
                {b.forecast && arrived > 0 && (
                  <>
                    <line x1={x(i)} x2={x(i)} y1={y(0)} y2={y(got)} stroke="var(--color-second)" strokeWidth={1.5 * k} opacity={0.6} />
                    <circle cx={x(i)} cy={y(got)} r={(brief ? 4 : 6) * k} fill="var(--color-second)" stroke="var(--color-surface)" strokeWidth={2} />
                  </>
                )}
                <circle cx={x(i)} cy={y(b.value)} r={(active === i ? 5.5 : brief ? 2.5 : 4) * k} opacity={visible} fill={b.forecast ? "var(--color-surface)" : "var(--color-light)"} stroke={b.forecast ? "var(--color-light)" : "var(--color-surface)"} strokeWidth={2} />
                {!brief && active === null && (i === anchor || i > anchor + 1 || b.value === Math.max(...past.map((q) => q.value))) && (
                  <text x={x(i) - (b.forecast ? 12 * k : 0)} y={y(b.value) + (i === anchor ? 24 : -13) * k} opacity={visible} textAnchor={b.forecast ? "end" : "middle"} stroke="var(--color-surface)" strokeWidth={4} strokeOpacity={0.7} paintOrder="stroke" className="fill-ink text-[length:calc(14*var(--u))] font-semibold">{number(b.value / 1e6)}</text>
                )}
                <text x={x(i)} y={height - 6} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{width < 440 ? month(b.m)[0].toUpperCase() : month(b.m)}</text>
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <Tooltip
            x={x(active)} y={height / 2} width={width} title={`${month(bars[active].m, "long")} ${bars[active].y}`} figure={money(bars[active].value)} unit={bars[active].forecast ? t("previstos", "forecast") : undefined}
            details={[bars[active].forecast && { name: t("Já recebido", "Received so far"), value: compact(bars[active].forecast.received), color: "var(--color-second)" }]}
          >
            {bars[active].forecast && <Range {...bars[active].forecast} format={compact} />}
          </Tooltip>
        )}
      </div>
      {!brief && exceeded.length > 0 && (
        <p className="mt-4 border-t border-line pt-4 text-[length:calc(13*var(--u))] leading-relaxed text-muted">
          <strong className="font-semibold text-ink">{t("O modelo errou para baixo.", "The model guessed too low.")}</strong>{" "}
          {exceeded.map((f) => t(
            `Em ${month(f.m, "long")}, as notas já somam ${compact(f.received)}, ${percent(100 * (f.received / f.hi - 1))} acima do teto previsto.`,
            `In ${month(f.m, "long")}, invoices already add up to ${compact(f.received)}, ${percent(100 * (f.received / f.hi - 1))} above the top of the range.`,
          )).join(" ")}
        </p>
      )}
    </Panel>
  );
}

/** The forecast inside its range, and how much has arrived. */
function Range({ v, lo, hi, received, format }: { v: number; lo: number; hi: number; received: number; format: (value: number) => string }) {
  const { t } = useSettings();
  const place = (value: number) => `${Math.min(100, (100 * value) / Math.max(hi, received))}%`;
  return (
    <div className="px-4 pb-3">
      <div className="relative h-1.5 rounded-full bg-raised">
        <span className="absolute inset-y-0 rounded-full bg-light/35" style={{ left: place(lo), right: `calc(100% - ${place(hi)})` }} />
        <span className="absolute inset-y-0 left-0 rounded-full bg-second/60" style={{ width: place(received) }} />
        <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-light shadow-[0_0_10px_rgb(242_182_81/0.7)]" style={{ left: place(v) }} />
      </div>
      <p className="mt-2 text-muted">{t("Faixa provável", "Likely range")} <span className="text-ink">{format(lo)}</span> {t("a", "to")} <span className="text-ink">{format(hi)}</span></p>
    </div>
  );
}

export function TrackRecord({ data }: { data: Overview }) {
  const { t, percent, number } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([400, 280]);
  const first = data.accuracy[0];
  const k = useScale();
  const left = 52 * k, top = 4;
  const row = (height - top) / first.years.length;
  const x = scaleLinear([0, Math.max(...first.years.flatMap((r) => [r.naive, r.model]))], [left + 26 * k, width - 54 * k]);
  const p = useEntrance(2400, 400, "linear");
  const others = first.years.filter((r) => r.year !== data.pandemic.year);
  const withoutPandemic = others.reduce((sum, r) => sum + r.model, 0) / others.length;
  const wins = first.years.filter((r) => r.model < r.naive).length;

  return (
    <Panel
      className="lg:col-span-5"
      title={t(`O modelo venceu em ${wins} de ${first.years.length} anos`, `The model won in ${wins} of ${first.years.length} years`)}
      note={t(
        "Erro ao prever o total do mês seguinte, com modelos treinados só no passado. Mais à esquerda é melhor.",
        "Error when predicting the next month's total, with models trained only on the past. Further left is better.",
      )}
      table={{
        head: [t("Ano", "Year"), t("Repetir o mês anterior", "Repeat last month"), t("Modelo", "Model")],
        rows: first.years.map((r) => [r.year, percent(r.naive), percent(r.model)]),
      }}
    >
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-light)" shape="dot">{t("Modelo", "Model")}</Key>
        <Key color="var(--color-second)" shape="dot">{t("Repetir o mês anterior", "Repeat last month")}</Key>
      </div>
      <div ref={ref} className="relative min-h-[230px] flex-1">
        <svg width={width} height={height} className="absolute inset-0 block" role="img" aria-label={t("Erro por ano", "Error by year")}>
          {first.years.map((r, i) => {
            const cy = top + row * (i + 0.5), model = r.naive + (r.model - r.naive) * turn(p, i, first.years.length, 0.45, "inOut");
            return (
              <g key={r.year} data-hint={`${r.year}, ${t("diferença para o palpite simples", "difference from the simple guess")}|${number(Math.round(10 * (r.model - r.naive)) / 10)} ${t("pontos", "points")}`}>
                <rect x={0} y={cy - row / 2 + 1.5} width={width} height={row - 3} fill="var(--color-page)" opacity={0.6} />
                <text x={12 * k} y={cy + 4 * k} className="fill-ink text-[length:calc(13*var(--u))]">{r.year}</text>
                <line x1={x(model)} x2={x(r.naive)} y1={cy} y2={cy} stroke={r.model < r.naive ? "#7d571b" : "#566166"} strokeWidth={3 * k} strokeLinecap="round" />
                {([[r.naive, "var(--color-second)", r.naive >= r.model], [model, "var(--color-light)", r.model > r.naive]] as const).map(([value, color, isRight]) => (
                  <g key={color}>
                    <circle cx={x(value)} cy={cy} r={Math.min(8 * k, row * 0.24)} fill={color} stroke="var(--color-surface)" strokeWidth={2} />
                    <text x={x(value) + (isRight ? 15 : -15) * k} y={cy + 4 * k} textAnchor={isRight ? "start" : "end"} className={`text-[length:calc(13*var(--u))] ${color === "var(--color-light)" ? "fill-ink font-semibold" : "fill-muted"}`}>{percent(Math.round(value * 10) / 10)}</text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-3 text-[length:calc(13*var(--u))] leading-relaxed text-muted">
        {t("Erro médio", "Average error")}: {percent(first.model)} {t("contra", "against")} {percent(first.naive)}.{" "}
        {t("Três meses à frente", "Three months ahead")}: {percent(data.accuracy[2].model)} {t("contra", "against")} {percent(data.accuracy[2].naive)}.{" "}
        {t(
          `O pior ano, ${data.pandemic.year}, foi o da pandemia, que nenhum dado anterior indicava. Sem ele, o erro do mês seguinte seria de ${percent(withoutPandemic)}.`,
          `The worst year, ${data.pandemic.year}, was the pandemic, which no earlier data hinted at. Without it, the next-month error would be ${percent(withoutPandemic)}.`,
        )}
      </p>
    </Panel>
  );
}
