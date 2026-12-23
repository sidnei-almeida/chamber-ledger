"use client";

import { scaleBand, scaleLinear } from "d3-scale";
import { useEffect, useRef, useState } from "react";
import { STATES, type Category, type Deputy, type DeputyYear, type Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Photo } from "./Deputies";
import { useTween } from "./motion";
import { Key, Rows, Tooltip, useWidth } from "./ui";

export function Profile({ deputy, year, gap, data, medians, onClose }: {
  deputy: Deputy; year: string; gap: number | null; data: Overview; medians: (number | null)[]; onClose: () => void;
}) {
  const { t, lang, compact, money, percent, date } = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [years, setYears] = useState<Record<string, DeputyYear> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const request = new AbortController();
    fetch(`/data/deputies/${deputy.id}.json`, { signal: request.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setYears)
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [deputy.id]);

  const detail = years?.[year];
  const names = new Map<string, Category>(data.categories.map((c) => [c.key, c]));
  const name = (key: string) => names.get(key)?.[lang] ?? key;
  const cats = detail ? Object.entries(detail.cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];

  return (
    <dialog
      ref={dialog} onClose={onClose} aria-label={deputy.n}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
      className="profile fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[600px] overflow-y-auto bg-surface text-ink"
    >
      <div className="p-5 sm:p-8">
        <header className="flex items-start gap-4">
          <Photo deputy={deputy} size={72} />
          <div className="min-w-0 flex-1 pt-1">
            <h2 className="text-[length:calc(22*var(--u))] leading-tight font-semibold tracking-[-0.015em]">{deputy.n}</h2>
            <p className="mt-1 text-[length:calc(14*var(--u))] text-muted">{deputy.p} · {deputy.uf ? STATES[deputy.uf] : ""} · {year}</p>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-md border border-line px-3 py-1.5 text-[length:calc(13*var(--u))] hover:bg-page">
            {t("Fechar", "Close")}
          </button>
        </header>

        <dl className="my-7 grid grid-cols-3 gap-4 border-y border-line py-4">
          {[
            [t("Total no ano", "Year total"), compact(deputy.v)],
            [t("Média por mês", "Monthly average"), compact(deputy.a)],
            [t("Contra o estado", "Against the state"), gap === null ? "–" : percent(gap, true)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[length:calc(12*var(--u))] text-muted">{label}</dt>
              <dd className="mt-0.5 text-[length:calc(20*var(--u))] font-semibold tracking-[-0.01em]">{value}</dd>
            </div>
          ))}
        </dl>

        {failed && <p className="text-[length:calc(14*var(--u))]">{t("Não foi possível carregar os detalhes. Feche e tente de novo.", "The details could not be loaded. Close this and try again.")}</p>}
        {!detail && !failed && <p className="text-[length:calc(14*var(--u))] text-muted">{t("Carregando…", "Loading…")}</p>}
        {detail && (
          <div className="space-y-8">
            <Months values={detail.months} medians={medians} />
            <section>
              <h3 className="mb-3 text-[length:calc(15*var(--u))] font-semibold">{t("Com o que gastou", "What it was spent on")}</h3>
              <div className="[&_li]:h-[calc(30*var(--u))]"><Rows items={cats.map(([key, value]) => ({ key, name: name(key), value, text: compact(value), hint: `${name(key)}|${money(value)}` }))} /></div>
            </section>
            <section>
              <h3 className="mb-1 text-[length:calc(15*var(--u))] font-semibold">{t("Principais fornecedores", "Main suppliers")}</h3>
              <ul className="text-[length:calc(14*var(--u))]">
                {detail.suppliers.map(([supplier, value, count], i) => (
                  <li key={i} style={{ animationDelay: `${i * 60}ms` }} className="rise flex justify-between gap-4 border-b border-line py-2.5">
                    <span className="min-w-0"><span className="block truncate">{supplier ?? t("Não informado", "Not stated")}</span>
                      <span className="text-[length:calc(12*var(--u))] text-muted">{count} {count === 1 ? t("lançamento", "entry") : t("lançamentos", "entries")}</span></span>
                    <span className="shrink-0">{money(value)}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="mb-1 text-[length:calc(15*var(--u))] font-semibold">{t("Maiores despesas", "Largest expenses")}</h3>
              <ul className="text-[length:calc(14*var(--u))]">
                {detail.top.map((e, i) => (
                  <li key={i} style={{ animationDelay: `${i * 60}ms` }} className="rise flex justify-between gap-4 border-b border-line py-2.5">
                    <span className="min-w-0"><span className="block truncate">{e.s ?? t("Não informado", "Not stated")}</span>
                      <span className="text-[length:calc(12*var(--u))] text-muted">{name(e.c)}{e.d ? ` · ${date(e.d)}` : ""}</span></span>
                    <span className="shrink-0 text-right">{money(e.v)}
                      {e.u?.startsWith("https://") && (
                        <a href={e.u} target="_blank" rel="noreferrer" className="block text-[length:calc(12*var(--u))] text-light underline underline-offset-2">{t("Ver nota", "View invoice")}</a>
                      )}</span>
                  </li>
                ))}
              </ul>
            </section>
            <p className="text-[length:calc(12*var(--u))] leading-relaxed text-muted">
              {t("Valores sem correção pela inflação. Gastar acima da mediana não indica irregularidade.", "Not adjusted for inflation. Spending above the median does not indicate wrongdoing.")}
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}

function Months({ values, medians }: { values: number[]; medians: (number | null)[] }) {
  const { t, compact, money, month } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(536);
  const [active, setActive] = useState<number | null>(null);
  const grown = useTween(values, { duration: 1000 });
  const height = 200, left = 68, bottom = 24;
  const x = scaleBand(values.map((_, i) => i), [left, width]).padding(0.3);
  const size = Math.min(24, x.bandwidth());
  const y = scaleLinear([Math.min(0, ...values), Math.max(1, ...values, ...medians.map((m) => m ?? 0))], [height - bottom, 8]).nice(3);
  const center = (i: number) => x(i)! + x.bandwidth() / 2;

  return (
    <section>
      <h3 className="mb-2 text-[length:calc(15*var(--u))] font-semibold">{t("Mês a mês", "Month by month")}</h3>
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <Key color="var(--color-accent)" shape="box">{t("Deputado", "Deputy")}</Key>
        <Key color="var(--color-second)">{t("Mediana do estado", "State median")}</Key>
      </div>
      <div ref={ref} className="relative">
        <svg width={width} height={height} className="block" role="group" aria-label={t("Gasto por mês", "Spending by month")} onPointerLeave={() => setActive(null)}>
          {y.ticks(3).map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--color-grid)" />
              <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[length:calc(12*var(--u))]">{compact(tick)}</text>
            </g>
          ))}
          {values.map((value, i) => (
            <g key={i} tabIndex={0} role="img" aria-label={`${month(i + 1, "long")}: ${money(value)}`} className="outline-none"
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} opacity={active === null || active === i ? 1 : 0.55}>
              <rect x={x(i)! - 4} width={x.bandwidth() + 8} height={height} fill="transparent" />
              <rect x={center(i) - size / 2} width={size} y={Math.min(y(0), y(grown[i]))} height={Math.abs(y(0) - y(grown[i]))} rx={2} fill="var(--color-accent)" />
              {medians[i] != null && <line x1={x(i)! - 2} x2={x(i)! + x.bandwidth() + 2} y1={y(medians[i]!)} y2={y(medians[i]!)} stroke="var(--color-surface)" strokeWidth={5} />}
              {medians[i] != null && <line x1={x(i)! - 2} x2={x(i)! + x.bandwidth() + 2} y1={y(medians[i]!)} y2={y(medians[i]!)} stroke="var(--color-second)" strokeWidth={2.5} />}
              <text x={center(i)} y={height - 6} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{width < 420 ? month(i + 1)[0].toUpperCase() : month(i + 1)}</text>
            </g>
          ))}
        </svg>
        {active !== null && (
          <Tooltip
            x={center(active)} y={height / 2} width={width} title={month(active + 1, "long")} figure={money(values[active])}
            details={[medians[active] != null && { name: t("Mediana do estado", "State median"), value: money(medians[active]!), color: "var(--color-second)" }]}
          />
        )}
      </div>
    </section>
  );
}
