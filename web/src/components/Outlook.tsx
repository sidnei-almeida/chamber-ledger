"use client";

import { scaleBand, scaleLinear } from "d3-scale";
import { useState } from "react";
import type { Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Key, Panel, Tooltip, useWidth } from "./ui";

const HEIGHT = 280;

export function Outlook({ data }: { data: Overview }) {
  const { t, compact, money, month, percent } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(660);
  const [active, setActive] = useState<number | null>(null);
  const [year, last] = data.lastComplete;
  const past = data.monthly.filter((p) => p.y === year && p.m <= last).map((p) => ({ m: p.m, value: p.v, forecast: null }));
  const future = data.forecast.map((f) => ({ m: f.m, value: f.v, forecast: f }));
  const bars = [...past, ...future];
  const left = 58, top = 14, bottom = 26;
  const x = scaleBand(bars.map((_, i) => i), [left, width]).padding(0.3);
  const size = Math.min(24, x.bandwidth());
  const y = scaleLinear([0, Math.max(...bars.map((b) => Math.max(b.value, b.forecast?.hi ?? 0, b.forecast?.received ?? 0)))], [HEIGHT - bottom, top]).nice(4);
  const center = (i: number) => x(i)! + x.bandwidth() / 2;
  const exceeded = data.forecast.filter((f) => f.received > f.hi);

  return (
    <Panel
      className="lg:col-span-3"
      title={t("O que esperar dos próximos meses", "What to expect in the next months")}
      note={t(
        `Previsão feita com dados até ${month(last, "long")}. Valores sem correção pela inflação.`,
        `Forecast made with data through ${month(last, "long")}. Not adjusted for inflation.`,
      )}
      table={{
        head: [t("Mês", "Month"), t("Gasto ou previsão", "Spending or forecast"), t("Faixa de 80%", "80% range"), t("Já recebido", "Received so far")],
        rows: bars.map((b) => [month(b.m), money(b.value), b.forecast ? `${compact(b.forecast.lo)} – ${compact(b.forecast.hi)}` : "", b.forecast ? money(b.forecast.received) : ""]),
      }}
    >
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5">
        <Key color="var(--color-accent)" shape="box">{t("Gasto", "Spending")}</Key>
        <Key color="#b9d6c6" shape="box">{t("Faixa prevista (80%)", "Forecast range (80%)")}</Key>
        <Key color="var(--color-second)" shape="dot">{t("Notas já recebidas", "Invoices received so far")}</Key>
      </div>
      <div ref={ref} className="relative">
        <svg width={width} height={HEIGHT} className="block" role="group" aria-label={t("Gasto e previsão por mês", "Spending and forecast by month")} onPointerLeave={() => setActive(null)}>
          {y.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px]">{compact(tick)}</text>
            </g>
          ))}
          {bars.map((b, i) => (
            <g
              key={i} tabIndex={0} role="img" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              aria-label={`${month(b.m, "long")}: ${money(b.value)}`} className="outline-none" opacity={active === null || active === i ? 1 : 0.55}
            >
              <rect x={x(i)! - 4} y={0} width={x.bandwidth() + 8} height={HEIGHT} fill="transparent" />
              {b.forecast ? (
                <>
                  <rect x={center(i) - size / 2} y={y(b.forecast.hi)} width={size} height={y(b.forecast.lo) - y(b.forecast.hi)} rx={4} fill="#b9d6c6" />
                  <line x1={center(i) - size / 2} x2={center(i) + size / 2} y1={y(b.value)} y2={y(b.value)} stroke="var(--color-accent)" strokeWidth={2} />
                  <circle cx={center(i)} cy={y(b.forecast.received)} r={5} fill="var(--color-second)" stroke="white" strokeWidth={2} />
                </>
              ) : (
                <path
                  d={`M${center(i) - size / 2},${y(0)}V${y(b.value) + 4}q0,-4 4,-4h${size - 8}q4,0 4,4V${y(0)}Z`}
                  fill="var(--color-accent)"
                />
              )}
              <text x={center(i)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted text-[12px]">{width < 440 ? month(b.m)[0].toUpperCase() : month(b.m)}</text>
            </g>
          ))}
        </svg>
        {active !== null && (
          <Tooltip x={center(active)} y={HEIGHT / 2} width={width}>
            <span className="block text-muted">{month(bars[active].m, "long")} {year}</span>
            <strong className="block text-[15px] font-semibold">{money(bars[active].value)}</strong>
            {bars[active].forecast && (
              <span className="text-muted">
                {t("previsto, entre", "forecast, between")} {compact(bars[active].forecast.lo)} {t("e", "and")} {compact(bars[active].forecast.hi)}
                <br />{compact(bars[active].forecast.received)} {t("já recebidos", "received so far")}
              </span>
            )}
          </Tooltip>
        )}
      </div>
      {exceeded.length > 0 && (
        <p className="mt-4 border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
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

export function TrackRecord({ data }: { data: Overview }) {
  const { t, percent, number } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(400);
  const first = data.accuracy[0];
  const row = 28, left = 40, top = 4;
  const x = scaleLinear([0, Math.max(...first.years.flatMap((r) => [r.naive, r.model]))], [left, width - 18]).nice(4);
  const height = top + first.years.length * row + 22;
  const others = first.years.filter((r) => r.year !== data.pandemic.year);
  const withoutPandemic = others.reduce((sum, r) => sum + r.model, 0) / others.length;
  const wins = first.years.filter((r) => r.model < r.naive).length;

  return (
    <Panel
      className="lg:col-span-2"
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
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5">
        <Key color="var(--color-accent)" shape="dot">{t("Modelo", "Model")}</Key>
        <Key color="var(--color-second)" shape="dot">{t("Repetir o mês anterior", "Repeat last month")}</Key>
      </div>
      <div ref={ref}>
        <svg width={width} height={height} className="block" role="img" aria-label={t("Erro por ano", "Error by year")}>
          {x.ticks(4).map((tick) => (
            <g key={tick}>
              <line x1={x(tick)} x2={x(tick)} y1={top} y2={height - 22} stroke="var(--color-grid)" />
              <text x={x(tick)} y={height - 5} textAnchor="middle" className="fill-muted text-[12px]">{number(tick)}%</text>
            </g>
          ))}
          {first.years.map((r, i) => {
            const cy = top + row * (i + 0.5);
            return (
              <g key={r.year}>
                <title>{`${r.year}: ${t("modelo", "model")} ${percent(r.model)}, ${t("mês anterior", "last month")} ${percent(r.naive)}`}</title>
                <rect x={0} y={cy - row / 2} width={width} height={row} fill="transparent" />
                <text x={0} y={cy + 4} className="fill-muted text-[12px]">{r.year}</text>
                <line x1={x(r.model)} x2={x(r.naive)} y1={cy} y2={cy} stroke="#c9d2cc" strokeWidth={2} />
                <circle cx={x(r.naive)} cy={cy} r={5} fill="var(--color-second)" stroke="white" strokeWidth={2} />
                <circle cx={x(r.model)} cy={cy} r={5} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-auto pt-4 text-[13px] leading-relaxed text-muted">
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
