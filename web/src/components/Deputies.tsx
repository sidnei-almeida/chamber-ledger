"use client";

import { geoIdentity, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { scaleLinear } from "d3-scale";
import { useMemo, useState } from "react";
import states from "@/data/states.json";
import { median, MIN_MONTHS, STATES, type Deputy } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Key, Panel, Segmented, Tooltip, useWidth } from "./ui";

export type Ranked = Deputy & { avg: number; gap: number };

/** Adds each deputy's average month and its distance from the state's median. */
export function rank(deputies: Deputy[], real: boolean): Ranked[] {
  const kept = deputies.filter((d) => d.m >= MIN_MONTHS && d.uf).map((d) => ({ ...d, avg: real ? d.ar : d.a }));
  const groups = Map.groupBy(kept, (d) => d.uf);
  const medians = new Map([...groups].map(([uf, list]) => [uf, median(list.map((d) => d.avg))]));
  return kept.map((d) => ({ ...d, gap: 100 * (d.avg / medians.get(d.uf)! - 1) }));
}

type Metric = "gap" | "avg";

/** Places dots side by side along x, stacking them outwards only where they would overlap. */
function swarm(list: Ranked[], x: (d: Ranked) => number, radius: number) {
  const gap = radius * 2 + 1;
  const placed: { d: Ranked; x: number; y: number }[] = [];
  for (const d of [...list].sort((a, b) => x(a) - x(b))) {
    const cx = x(d);
    const near: typeof placed = [];
    for (let i = placed.length - 1; i >= 0 && cx - placed[i].x < gap; i--) near.push(placed[i]);
    const options = [0, ...near.flatMap((p) => {
      const dy = Math.sqrt(gap ** 2 - (cx - p.x) ** 2) + 0.01;
      return [p.y - dy, p.y + dy];
    })].sort((a, b) => Math.abs(a) - Math.abs(b));
    const y = options.find((o) => near.every((p) => (cx - p.x) ** 2 + (o - p.y) ** 2 >= gap ** 2 - 0.001)) ?? 0;
    placed.push({ d, x: cx, y });
  }
  return placed;
}

export function DeputySwarm({ list, uf, party, onOpen }: {
  list: Ranked[]; uf: string; party: string; onOpen: (id: number) => void;
}) {
  const { t, compact, money, percent } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(1100);
  const [metric, setMetric] = useState<Metric>("gap");
  const [active, setActive] = useState<number | null>(null);

  const { dots, x, height, middle, radius } = useMemo(() => {
    const values = list.map((d) => d[metric]);
    const x = scaleLinear([Math.min(...values), Math.max(...values)], [26, width - 26]).nice();
    // In some years nearly everyone spends the same, so the dots shrink to keep the chart on one screen.
    let radius = width < 600 ? 3.5 : 5.5;
    let dots, reach;
    do {
      radius -= 0.5;
      dots = swarm(list, (d) => x(d[metric]), radius);
      reach = Math.max(40, ...dots.map((p) => Math.abs(p.y))) + radius + 6;
    } while (reach > 230 && radius > 2);
    return { dots, x, height: reach * 2 + 50, middle: reach + 22, radius };
  }, [list, metric, width]);

  const matches = (d: Ranked) => (!uf || d.uf === uf) && (!party || d.p === party);
  const filtering = Boolean(uf || party);
  const shown = active === null ? null : dots[active];
  const center = metric === "gap" ? 0 : median(list.map((d) => d.avg));
  const format = (v: number) => (metric === "gap" ? percent(v, true) : compact(v));
  const top = list.filter(matches).sort((a, b) => b[metric] - a[metric]).slice(0, 6);

  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left, py = e.clientY - box.top - middle;
    let best = -1, distance = 24 ** 2;
    dots.forEach((p, i) => {
      if (filtering && !matches(p.d)) return;
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < distance) { distance = d; best = i; }
    });
    return best < 0 ? null : best;
  };

  return (
    <Panel
      title={t("Cada ponto é um deputado", "Every dot is a deputy")}
      note={metric === "gap"
        ? t("Gasto médio por mês comparado à mediana do próprio estado. Clique em um ponto para abrir o perfil.", "Average monthly spending against the median of the deputy's own state. Click a dot to open the profile.")
        : t("Gasto médio por mês. Estados distantes de Brasília têm um limite maior.", "Average monthly spending. States far from Brasília have a higher allowance.")}
      actions={
        <Segmented<Metric>
          label={t("Medida", "Measure")} value={metric} onChange={(m) => { setMetric(m); setActive(null); }}
          options={[["gap", t("Contra o estado", "Against the state")], ["avg", t("Em reais", "In reais")]]}
        />
      }
      table={{
        head: [t("Deputado", "Deputy"), t("Média por mês", "Monthly average"), t("Contra o estado", "Against the state")],
        rows: list.filter(matches).sort((a, b) => b[metric] - a[metric]).map((d) => [`${d.n} (${d.p}-${d.uf})`, money(d.avg), percent(d.gap, true)]),
      }}
    >
      {filtering && (
        <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1.5">
          <Key color="var(--color-accent)" shape="dot">{[party, uf && STATES[uf]].filter(Boolean).join(" · ")}</Key>
          <Key color="#d3dad5" shape="dot">{t("Demais deputados", "Other deputies")}</Key>
        </div>
      )}
      <div ref={ref} className="relative">
        <svg
          width={width} height={height} role="img" className={`block touch-pan-y ${shown ? "cursor-pointer" : ""}`}
          aria-label={t("Distribuição dos deputados por gasto. A tabela traz todos os nomes.", "Deputies by spending. The table view lists every name.")}
          onPointerMove={(e) => setActive(nearest(e))} onPointerLeave={() => setActive(null)}
          onClick={(e) => { const hit = nearest(e as React.PointerEvent<SVGSVGElement>); if (hit !== null) onOpen(dots[hit].d.id); }}
        >
          {x.ticks(width < 600 ? 4 : 8).map((tick) => (
            <g key={tick}>
              <line x1={x(tick)} x2={x(tick)} y1={20} y2={height - 24} stroke="var(--color-grid)" />
              <text x={x(tick)} y={height - 6} textAnchor="middle" className="fill-muted text-[12px]">{format(tick)}</text>
            </g>
          ))}
          {dots.map(({ d, x: cx, y }) => (
            <circle key={d.id} cx={cx} cy={middle + y} r={radius} fill={!filtering ? "#62a582" : matches(d) ? "var(--color-accent)" : "#d3dad5"} />
          ))}
          <line x1={x(center)} x2={x(center)} y1={20} y2={height - 24} stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="6 4" />
          <text x={x(center)} y={13} textAnchor="middle" className="fill-ink text-[12px] font-medium">
            {metric === "gap" ? t("Mediana do estado", "State median") : `${t("Mediana", "Median")}: ${compact(center)}`}
          </text>
          {shown && <circle cx={shown.x} cy={middle + shown.y} r={radius + 3} fill="var(--color-accent)" stroke="var(--color-ink)" strokeWidth={2} />}
        </svg>
        {shown && (
          <Tooltip x={shown.x} y={middle + shown.y} width={width}>
            <strong className="block font-semibold">{shown.d.n}</strong>
            <span className="block text-muted">{shown.d.p}-{shown.d.uf}</span>
            <span className="block">{money(shown.d.avg)} {t("por mês", "a month")}</span>
            <span className="block text-muted">{percent(shown.d.gap, true)} {t("contra o estado", "against the state")}</span>
          </Tooltip>
        )}
      </div>
      <h4 className="mt-6 mb-3 text-[13px] font-medium text-muted">
        {metric === "gap" ? t("Mais acima da mediana do próprio estado", "Furthest above their state's median") : t("Maiores médias mensais", "Highest monthly averages")}
      </h4>
      <ol className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {top.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => onOpen(d.id)} className="group flex w-full items-center gap-3 border-t border-line py-2.5 text-left">
              <Photo deputy={d} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium group-hover:underline">{d.n}</span>
                <span className="text-[12px] text-muted">{d.p}-{d.uf}</span>
              </span>
              <span className="text-[14px] font-medium">{format(d[metric])}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function Photo({ deputy, size }: { deputy: Deputy; size: number }) {
  const [failed, setFailed] = useState(false);
  const initials = deputy.n.split(" ").filter((w) => w.length > 2).slice(0, 2).map((w) => w[0]).join("");
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-band text-[12px] font-medium text-muted" style={{ width: size, height: size }}>
      {failed ? initials : (
        // eslint-disable-next-line @next/next/no-img-element -- small official photos, served by the Chamber
        <img
          src={`https://www.camara.leg.br/internet/deputado/bandep/${deputy.rid}.jpg`} alt="" loading="lazy"
          className="size-full object-cover object-top" onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

const MAP_RAMP = ["#cfe3d7", "#9cc7af", "#62a582", "#2f855c", "#0a5236"];

export function StateMap({ list, uf, onSelect }: { list: Ranked[]; uf: string; onSelect: (uf: string) => void }) {
  const { t, compact, money } = useSettings();
  const [ref, width] = useWidth<HTMLDivElement>(480);
  const [active, setActive] = useState<string | null>(null);
  const height = Math.min(520, width);
  const shapes = useMemo(() => {
    const collection = states as unknown as GeoPermissibleObjects & { features: (GeoPermissibleObjects & { properties: { uf: string } })[] };
    const path = geoPath(geoIdentity().reflectY(true).fitSize([width, height], collection));
    return collection.features.map((f) => ({ uf: f.properties.uf, d: path(f)!, center: path.centroid(f) }));
  }, [width, height]);

  const groups = Map.groupBy(list, (d) => d.uf!);
  const values = new Map([...groups].map(([key, deputies]) => [key, median(deputies.map((d) => d.avg))]));
  const all = [...values.values()];
  const low = Math.min(...all), high = Math.max(...all);
  const color = (value: number) => MAP_RAMP[Math.min(4, Math.floor((5 * (value - low)) / (high - low || 1)))];
  const shown = shapes.find((s) => s.uf === active);
  const order = [...shapes].sort((a, b) => Number(a.uf === uf) - Number(b.uf === uf));

  return (
    <Panel
      title={t("Quanto gasta um deputado típico, por estado", "What a typical deputy spends, by state")}
      note={t("Mediana da média mensal. Clique em um estado para destacá-lo nos deputados abaixo.", "Median of the monthly averages. Click a state to highlight it among the deputies below.")}
      table={{
        head: [t("Estado", "State"), t("Mediana por mês", "Monthly median"), t("Deputados", "Deputies")],
        rows: [...values].sort((a, b) => b[1] - a[1]).map(([key, value]) => [STATES[key], money(value), groups.get(key)!.length]),
      }}
    >
      <div ref={ref} className="relative">
        <svg width={width} height={height} className="block" role="group" aria-label={t("Mapa do Brasil", "Map of Brazil")} onPointerLeave={() => setActive(null)}>
          {order.map((s) => (
            <path
              key={s.uf} d={s.d} fill={values.has(s.uf) ? color(values.get(s.uf)!) : "#eee"} strokeLinejoin="round"
              stroke={s.uf === uf ? "var(--color-ink)" : "white"} strokeWidth={s.uf === uf ? 2.5 : 1.5}
              role="button" tabIndex={0} aria-pressed={s.uf === uf} aria-label={`${STATES[s.uf]}: ${money(values.get(s.uf) ?? 0)}`}
              className="cursor-pointer outline-none hover:brightness-90 focus-visible:stroke-ink"
              onPointerEnter={() => setActive(s.uf)} onFocus={() => setActive(s.uf)} onBlur={() => setActive(null)}
              onClick={() => onSelect(s.uf === uf ? "" : s.uf)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(s.uf === uf ? "" : s.uf); } }}
            />
          ))}
        </svg>
        {shown && (
          <Tooltip x={shown.center[0]} y={shown.center[1]} width={width}>
            <strong className="block text-[15px] font-semibold">{money(values.get(shown.uf) ?? 0)}</strong>
            <span className="text-muted">{STATES[shown.uf]} · {groups.get(shown.uf)?.length ?? 0} {t("deputados", "deputies")}</span>
          </Tooltip>
        )}
      </div>
      <div className="mt-auto flex items-center gap-2 pt-4 text-[13px] text-muted">
        {compact(low)}
        <span className="flex gap-[2px]">{MAP_RAMP.map((c) => <span key={c} className="h-2.5 w-7 rounded-[2px]" style={{ background: c }} />)}</span>
        {compact(high)} {t("por mês", "a month")}
      </div>
    </Panel>
  );
}
