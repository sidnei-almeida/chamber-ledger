"use client";

import { scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import { useState } from "react";
import type { Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Key, Panel, Tooltip, useWidth } from "./ui";

const HEIGHT = 280;

export function CeilingUse({ data }: { data: Overview }) {
  const { t, percent, number } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(660);
  const [active, setActive] = useState<number | null>(null);
  const { years } = data.ceiling;
  const latest = years[years.length - 1];
  const left = 46, right = 22, top = 12, bottom = 26;
  const x = scaleLinear([0, years.length - 1], [left, width - right]);
  const y = scaleLinear([40, 110], [HEIGHT - bottom, top]);
  type Row = (typeof years)[number];
  const middle = line<Row>().x((_, i) => x(i)).y((d) => y(d.median));
  const half = area<Row>().x((_, i) => x(i)).y0((d) => y(d.low)).y1((d) => y(d.high));
  const shown = active === null ? null : years[active];

  return (
    <Panel
      className="lg:col-span-3"
      title={t(`Em ${latest.y}, o deputado típico usou ${percent(latest.median)} do teto`, `In ${latest.y}, the typical deputy used ${percent(latest.median)} of the ceiling`)}
      note={t(
        "Cada estado tem um limite mensal. O que sobra acumula durante o ano e se perde em 31 de dezembro.",
        "Each state has a monthly limit. Unspent money adds up during the year and is lost on 31 December.",
      )}
      table={{
        head: [t("Ano", "Year"), t("Mediana", "Median"), t("Metade central", "Middle half"), t("Usaram 90% ou mais", "Used 90% or more")],
        rows: [...years].reverse().map((d) => [d.y, percent(d.median), `${number(d.low)}–${percent(d.high)}`, percent(d.above90)]),
      }}
    >
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5">
        <Key color="var(--color-accent)">{t("Deputado típico (mediana)", "Typical deputy (median)")}</Key>
        <Key color="#b9d6c6" shape="box">{t("Metade central dos deputados", "Middle half of deputies")}</Key>
      </div>
      <div ref={ref} className="relative">
        <svg
          width={width} height={HEIGHT} role="img" tabIndex={0} className="block touch-pan-y"
          aria-label={t("Parte do teto usada por ano", "Share of the ceiling used each year")}
          onPointerMove={(e) => setActive(Math.round(Math.min(years.length - 1, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? years.length) - 1));
            if (e.key === "ArrowRight") setActive((i) => Math.min(years.length - 1, (i ?? -1) + 1));
          }}
        >
          {[40, 60, 80].map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px]">{tick}%</text>
            </g>
          ))}
          <path d={half(years)!} fill="#b9d6c6" opacity={0.6} />
          <line x1={left} x2={width - right} y1={y(100)} y2={y(100)} stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="6 4" />
          <text x={left - 10} y={y(100) + 4} textAnchor="end" className="fill-ink text-[12px] font-medium">100%</text>
          <text x={left + 2} y={y(100) - 7} className="fill-ink text-[12px] font-medium">{t("Teto", "Ceiling")}</text>
          <path d={middle(years)!} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" />
          {years.map((d, i) => (width >= 480 ? i % 2 === 1 : i % 5 === 0) && (
            <text key={d.y} x={x(i)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted text-[12px]">{d.y}</text>
          ))}
          {shown && <line x1={x(active!)} x2={x(active!)} y1={top} y2={HEIGHT - bottom} stroke="var(--color-muted)" />}
          <circle cx={x(active ?? years.length - 1)} cy={y((shown ?? latest).median)} r={5} fill="var(--color-accent)" stroke="white" strokeWidth={2} />
        </svg>
        {shown && (
          <Tooltip x={x(active!)} y={HEIGHT / 2 + 20} width={width}>
            <span className="block text-muted">{shown.y}</span>
            <strong className="block text-[15px] font-semibold">{percent(shown.median)} {t("do teto", "of the ceiling")}</strong>
            <span className="text-muted">
              {t("metade central", "middle half")}: {number(shown.low)}–{percent(shown.high)}<br />
              {percent(shown.above90)} {t("usaram 90% ou mais", "used 90% or more")}
            </span>
          </Tooltip>
        )}
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-muted">
        {t(
          "Só deputados que ficaram o ano inteiro. Passar de 100% é possível: há passagens e adicionais de liderança fora do teto do estado, e o excesso é descontado do salário.",
          "Only deputies in office all year. Going over 100% is possible: some air tickets and leadership allowances sit outside the state's ceiling, and any excess is taken from the deputy's salary.",
        )}
      </p>
    </Panel>
  );
}

export function PublicityBan({ data }: { data: Overview }) {
  const { t, percent } = useSettings();
  const { elections } = data.ceiling;
  const bar = (value: number, color: string, label: string) => (
    <span className="flex items-center gap-2.5">
      <span className="h-3 shrink-0 rounded-r-[4px]" style={{ width: `${Math.abs(value) * 0.72}%`, background: color }} />
      <span className="text-[13px] whitespace-nowrap text-muted"><span className="sr-only">{label}: </span>{percent(Math.round(value))}</span>
    </span>
  );
  return (
    <Panel
      className="lg:col-span-2"
      title={t("Por que o gasto cai antes da eleição", "Why spending falls before an election")}
      note={t(
        "Candidatos não podem usar a cota com divulgação nos 120 dias antes do voto. Queda de julho a setembro, contra março a maio.",
        "Candidates cannot spend the allowance on publicity in the 120 days before the vote. Fall from March–May to July–September.",
      )}
      table={{
        head: [t("Eleição", "Election"), t("Divulgação", "Publicity"), t("Outros gastos", "Other spending")],
        rows: elections.map((e) => [e.y, percent(e.publicity), percent(e.rest)]),
      }}
    >
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5">
        <Key color="var(--color-second)" shape="box">{t("Divulgação", "Publicity")}</Key>
        <Key color="var(--color-accent)" shape="box">{t("Outros gastos", "Other spending")}</Key>
      </div>
      <ul className="flex flex-1 flex-col justify-between gap-3">
        {elections.map((e) => (
          <li key={e.y} className="grid grid-cols-[44px_1fr] items-center">
            <span className="text-[13px]">{e.y}</span>
            <span className="space-y-[2px]">
              {bar(e.publicity, "var(--color-second)", t("Divulgação", "Publicity"))}
              {bar(e.rest, "var(--color-accent)", t("Outros gastos", "Other spending"))}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
