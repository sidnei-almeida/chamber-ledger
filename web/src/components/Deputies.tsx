"use client";

import { geoIdentity, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { scaleLinear } from "d3-scale";
import { useMemo, useState } from "react";
import states from "@/data/states.json";
import { median, MIN_MONTHS, STATES, type Deputy } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { useEntrance } from "./motion";
import { Segmented } from "./controls";
import { Key, Panel, Tooltip, useScale, useSize } from "./ui";

export type Ranked = Deputy & { avg: number; gap: number };

/** Adds each deputy's average month and its distance from the state's median. */
export function rank(deputies: Deputy[], real: boolean): Ranked[] {
  const kept = deputies.filter((d) => d.m >= MIN_MONTHS && d.uf).map((d) => ({ ...d, avg: real ? d.ar : d.a }));
  const groups = Map.groupBy(kept, (d) => d.uf);
  const medians = new Map([...groups].map(([uf, list]) => [uf, median(list.map((d) => d.avg))]));
  return kept.map((d) => ({ ...d, gap: 100 * (d.avg / medians.get(d.uf)! - 1) }));
}

type Metric = "gap" | "avg";

/** The free place nearest to the middle, among stretches that are taken. */
function nearestFree(taken: [number, number][]) {
  let low = -Infinity, high = -Infinity;
  for (const [from, to] of taken.sort((a, b) => a[0] - b[0])) {
    if (from < high) { high = Math.max(high, to); continue; }
    if (low < 0 && high > 0) break;
    [low, high] = [from, to];
  }
  if (low >= 0 || high <= 0) return 0;
  return -low <= high ? low : high;
}

/** Places dots side by side along x, stacking them outwards only where they would overlap. Null if they reach past `limit`. */
function swarm(list: Ranked[], x: (d: Ranked) => number, radius: number, limit: number) {
  const gap = radius * 2 + 1;
  const dots = list.map((d) => ({ d, x: x(d), y: 0 })).sort((a, b) => a.x - b.x);
  for (const [i, dot] of dots.entries()) {
    const taken: [number, number][] = [];
    for (let j = i - 1; j >= 0 && dot.x - dots[j].x < gap; j--) {
      const reach = Math.sqrt(gap ** 2 - (dot.x - dots[j].x) ** 2) + 0.01;
      taken.push([dots[j].y - reach, dots[j].y + reach]);
    }
    dot.y = nearestFree(taken);
    if (Math.abs(dot.y) > limit) return null;
  }
  return dots;
}

export function DeputySwarm({ list, uf, party, onOpen }: {
  list: Ranked[]; uf: string; party: string; onOpen: (id: number) => void;
}) {
  const { t, compact, money, percent } = useSettings();
  const [ref, width, room] = useSize<HTMLDivElement>([700, 500]);
  const [metric, setMetric] = useState<Metric>("gap");
  const [active, setActive] = useState<number | null>(null);

  const { dots, x, height, middle, radius } = useMemo(() => {
    const values = list.map((d) => d[metric]);
    const x = scaleLinear([Math.min(...values), Math.max(...values)], [26, width - 26]).nice();
    // In some years nearly everyone spends the same, so the dots shrink to keep the chart on one screen.
    const smallest = 1.5;
    let radius = 11.5, dots = null;
    while (radius > smallest && !(dots = swarm(list, (d) => x(d[metric]), radius, room / 2 - 31 - radius))) radius -= 0.5;
    dots ??= swarm(list, (d) => x(d[metric]), smallest, Infinity)!;
    return { dots, x, height: room, middle: (room - 2) / 2, radius };
  }, [list, metric, width, room]);

  const left = useEntrance(400, 350, "linear") > 0;

  const matches = (d: Ranked) => (!uf || d.uf === uf) && (!party || d.p === party);
  const filtering = Boolean(uf || party);
  const shown = active === null ? null : dots[active];
  const center = metric === "gap" ? 0 : median(list.map((d) => d.avg));
  const format = (v: number) => (metric === "gap" ? percent(v, true) : compact(v));
  const ranking = list.filter(matches).sort((a, b) => b[metric] - a[metric]);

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
        values: ranking.map((d) => d[metric]),
      }}
    >
      {filtering && (
        <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1.5">
          <Key color="var(--color-accent)" shape="dot">{[party, uf && STATES[uf]].filter(Boolean).join(" · ")}</Key>
          <Key color="var(--color-faint)" shape="dot">{t("Demais deputados", "Other deputies")}</Key>
        </div>
      )}
      <div className="flex min-h-0 flex-1 gap-6 max-lg:flex-col">
      <div ref={ref} className="relative min-h-[320px] min-w-0 flex-1">
        <svg
          width={width} height={height} role="img" className={`absolute inset-0 block touch-pan-y ${shown ? "cursor-pointer" : ""}`}
          aria-label={t("Distribuição dos deputados por gasto. A tabela traz todos os nomes.", "Deputies by spending. The table view lists every name.")}
          onPointerMove={(e) => setActive(nearest(e))} onPointerLeave={() => setActive(null)}
          onClick={(e) => { const hit = nearest(e as React.PointerEvent<SVGSVGElement>); if (hit !== null) onOpen(dots[hit].d.id); }}
        >
          {x.ticks(width < 600 ? 5 : 8).map((tick) => (
            <g key={tick}>
              <line x1={x(tick)} x2={x(tick)} y1={20} y2={height - 24} stroke="var(--color-grid)" />
              <text x={x(tick)} y={height - 6} textAnchor="middle" className="fill-muted text-[length:calc(12*var(--u))]">{format(tick)}</text>
            </g>
          ))}
          {dots.map(({ d, x: cx, y }) => (
// Everyone starts at the median and travels to their own place, the furthest arriving last.
            <circle
              key={d.id} r={radius} className="transition-[transform,fill] duration-[1100ms,400ms] ease-[cubic-bezier(0.25,0.9,0.25,1)]"
              fill={!filtering ? "var(--color-accent)" : matches(d) ? "var(--color-light)" : "var(--color-faint)"}
              style={{ transform: left ? `translate(${cx}px, ${middle + y}px)` : `translate(${x(center)}px, ${middle}px)`, transitionDelay: `${Math.round(Math.abs(cx - x(center)) * 1.1)}ms, 0ms` }}
            />
          ))}
          <line x1={x(center)} x2={x(center)} y1={20} y2={height - 24} stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="6 4" />
          <text x={x(center)} y={13} textAnchor="middle" className="fill-ink text-[length:calc(12*var(--u))] font-medium">
            {metric === "gap" ? t("Mediana do estado", "State median") : `${t("Mediana", "Median")}: ${compact(center)}`}
          </text>
          {shown && <circle cx={shown.x} cy={middle + shown.y} r={radius + 3} fill="var(--color-accent)" stroke="var(--color-ink)" strokeWidth={2} />}
        </svg>
        {shown && (
          <Tooltip
            x={shown.x} y={middle + shown.y} width={width} lead={<Photo key={shown.d.id} deputy={shown.d} size={46} />}
            title={`${shown.d.n} · ${shown.d.p}-${shown.d.uf}`} figure={money(shown.d.avg)} unit={t("por mês", "a month")}
            details={[{ name: t("Contra a mediana do estado", "Against the state median"), value: percent(shown.d.gap, true) }]}
          />
        )}
      </div>
      <div className="flex min-h-0 flex-col lg:w-[calc(290*var(--u))]">
      <h3 className="mb-2 text-[length:calc(13*var(--u))] font-medium text-muted">
        {ranking.length} {ranking.length === 1 ? t("deputado", "deputy") : t("deputados", "deputies")}, {metric === "gap" ? t("do mais acima ao mais abaixo da mediana", "from furthest above to furthest below the median") : t("da maior à menor média mensal", "from highest to lowest monthly average")}
      </h3>
      <ol key={`${uf}-${party}-${metric}`} className="min-h-0 flex-1 overflow-y-auto pr-2 max-lg:max-h-[460px]">
        {ranking.map((d, i) => (
          <li key={d.id} style={{ animationDelay: `${Math.min(i, 18) * 40}ms` }} className="rise [contain-intrinsic-size:auto_62px] [content-visibility:auto]">
            <button type="button" onClick={() => onOpen(d.id)} className="group flex w-full items-center gap-2.5 border-t border-line py-2 text-left">
              <span className="w-6 shrink-0 text-right text-[length:calc(12*var(--u))] text-muted">{i + 1}</span>
              <Photo deputy={d} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[length:calc(14*var(--u))] font-medium group-hover:underline">{d.n}</span>
                <span className="text-[length:calc(12*var(--u))] text-muted">{d.p}-{d.uf}</span>
              </span>
              <span className="text-[length:calc(14*var(--u))] font-medium">{format(d[metric])}</span>
            </button>
          </li>
        ))}
      </ol>
      </div>
      </div>
    </Panel>
  );
}

export function Photo({ deputy, size }: { deputy: Deputy; size: number }) {
  const [failed, setFailed] = useState(false);
  const initials = deputy.n.split(" ").filter((w) => w.length > 2).slice(0, 2).map((w) => w[0]).join("");
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-band text-[length:calc(12*var(--u))] font-medium text-muted" style={{ width: size, height: size }}>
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

/** Bronze to gold. Each step holds about the same number of states; the ruler shows the real distances. */
const MAP_RAMP = ["#35270f", "#5a4015", "#84601b", "#b17f22", "#e0a63f"];

/** The country as a lit slab. A state rises when it is looked at or selected. */
export function StateMap({ list, uf, onSelect }: { list: Ranked[]; uf: string; onSelect: (uf: string) => void }) {
  const { t, compact, money } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([480, 480]);
  const k = useScale();
  const [active, setActive] = useState<string | null>(null);
  const depth = 15 * k, lift = 13 * k;
  const shapes = useMemo(() => {
    const collection = states as unknown as GeoPermissibleObjects & { features: (GeoPermissibleObjects & { properties: { uf: string } })[] };
    const path = geoPath(geoIdentity().reflectY(true).fitExtent([[4, lift + 4], [width - 4, height - depth - 8]], collection));
    return collection.features.map((f) => ({ uf: f.properties.uf, d: path(f)!, center: path.centroid(f), area: path.area(f) }));
  }, [width, height, depth, lift]);

  const groups = Map.groupBy(list, (d) => d.uf!);
  const ordered = [...groups].map(([key, deputies]) => ({ key, value: median(deputies.map((d) => d.avg)), count: deputies.length })).sort((a, b) => a.value - b.value);
  const place = new Map(ordered.map((s, i) => [s.key, i]));
  const level = (key: string) => Math.min(4, Math.floor((5 * place.get(key)!) / ordered.length));
  const lowest = ordered[0], highest = ordered[ordered.length - 1];
  // The slab grows out of the dark and the states light up, from the lowest spending to the highest.
  const risen = useEntrance(1300, 200), lit = useEntrance(1700, 500, "linear") * ordered.length;
  const color = (key: string) => (place.has(key) && place.get(key)! < lit ? MAP_RAMP[level(key)] : "#14171a");
  const focus = active ?? (uf || null);
  const shown = ordered.find((s) => s.key === focus);
  const raised = shapes.filter((s) => s.uf === uf || s.uf === active);
  const at = (value: number) => (100 * (value - lowest.value)) / (highest.value - lowest.value || 1);
  const layers = Array.from({ length: Math.round(depth / 1.5) }, (_, i, all = Math.round(depth / 1.5)) => ((all - i) / all) * depth * risen);

  return (
    <Panel
      title={t("Quanto gasta um deputado típico, por estado", "What a typical deputy spends, by state")}
      note={t("Mediana da média mensal. Clique em um estado para destacar os deputados dele.", "Median of the monthly averages. Click a state to highlight its deputies.")}
      table={{
        head: [t("Estado", "State"), t("Mediana por mês", "Monthly median"), t("Deputados", "Deputies")],
        rows: [...ordered].reverse().map((s) => [STATES[s.key], money(s.value), s.count]),
        values: [...ordered].reverse().map((s) => s.value),
      }}
    >
      <p className="mt-1 flex items-baseline gap-3" aria-live="polite">
        <strong className="font-display text-[length:calc(46*var(--u))] leading-none font-medium whitespace-nowrap">{compact(shown?.value ?? median(list.map((d) => d.avg)))}</strong>
        <span className="text-[length:calc(13*var(--u))] leading-snug text-muted">
          <span className="block font-medium text-ink">{shown ? STATES[shown.key] : t("Brasil", "Brazil")}</span>
          {t("por mês", "a month")} · {shown?.count ?? list.length} {(shown?.count ?? list.length) === 1 ? t("deputado", "deputy") : t("deputados", "deputies")}
        </span>
      </p>
      <div ref={ref} className="relative min-h-[320px] flex-1">
        <svg width={width} height={height} className="absolute inset-0 block overflow-visible" role="group" aria-label={t("Mapa do Brasil", "Map of Brazil")} onPointerLeave={() => setActive(null)}>
          <defs>
            <linearGradient id="map-sheen" gradientUnits="userSpaceOnUse" x1={width * 0.2} y1={0} x2={width * 0.75} y2={height}>
              <stop offset="0" stopColor="#fff3d6" stopOpacity={0.2} /><stop offset="0.45" stopColor="#fff3d6" stopOpacity={0.03} /><stop offset="1" stopColor="#050607" stopOpacity={0.4} />
            </linearGradient>
            <filter id="map-shadow" x="-40%" y="-40%" width="180%" height="200%"><feDropShadow dx="0" dy={9 * k} stdDeviation={7 * k} floodColor="#000" floodOpacity="0.75" /></filter>
            <g id="map-slab">{shapes.map((s) => <path key={s.uf} d={s.d} />)}</g>
          </defs>
          <g pointerEvents="none">
            {layers.map((dy, i) => <use key={i} href="#map-slab" y={dy} fill={i === 0 ? "#000" : "#1b1409"} stroke={i === 0 ? "#000" : "#1b1409"} strokeWidth={1} />)}
            <use href="#map-slab" y={1.2} fill="none" stroke="#8a662a" strokeWidth={1} opacity={risen * 0.8} />
          </g>
          {shapes.map((s) => (
            <path
              key={s.uf} d={s.d} fill={color(s.uf)} stroke="#0c0e10" strokeWidth={1} strokeLinejoin="round"
              role="button" tabIndex={0} aria-pressed={s.uf === uf} aria-label={`${STATES[s.uf]}: ${money(ordered[place.get(s.uf) ?? -1]?.value ?? 0)}`}
              className="cursor-pointer outline-none transition-[fill] duration-700"
              onPointerEnter={() => setActive(s.uf)} onFocus={() => setActive(s.uf)} onBlur={() => setActive(null)}
              onClick={() => onSelect(s.uf === uf ? "" : s.uf)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(s.uf === uf ? "" : s.uf); } }}
            />
          ))}
          <use href="#map-slab" fill="url(#map-sheen)" pointerEvents="none" />
          {shapes.filter((s) => s.area > 900 * k * k && !raised.includes(s)).map((s) => (
            <text
              key={s.uf} x={s.center[0]} y={s.center[1] + 4 * k} textAnchor="middle" pointerEvents="none" opacity={place.get(s.uf)! < lit ? 1 : 0}
              className="text-[length:calc(11*var(--u))] font-semibold transition-opacity duration-700" fill={place.has(s.uf) && level(s.uf) > 2 ? "#1a1206" : "#e9dcc0"}
            >{s.uf}</text>
          ))}
          {raised.map((s) => (
            <g key={s.uf} pointerEvents="none" filter="url(#map-shadow)">
              {Array.from({ length: 7 }, (_, i) => <path key={i} d={s.d} transform={`translate(0 ${-(lift * i) / 7})`} fill="#4a3412" stroke="#4a3412" />)}
              <path d={s.d} transform={`translate(0 ${-lift})`} fill={s.uf === active || !active ? "#ffd68a" : color(s.uf)} stroke="#fff3d6" strokeWidth={1.25} strokeLinejoin="round" className="map-lift" />
              <text x={s.center[0]} y={s.center[1] + 4 * k - lift} textAnchor="middle" fill={s.uf === active || !active || level(s.uf) > 2 ? "#1a1206" : "#e9dcc0"} className="text-[length:calc(11*var(--u))] font-semibold">{s.uf}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="pt-2 text-[length:calc(12*var(--u))] text-muted">
        <div className="relative mx-1 h-[calc(26*var(--u))]" aria-hidden>
          <span className="absolute inset-x-0 bottom-0 h-px bg-line" />
          {ordered.map((s) => {
            const on = s.key === focus;
            return (
              <span
                key={s.key} data-hint={`${STATES[s.key]}|${money(s.value)}`} onPointerEnter={() => setActive(s.key)} onPointerLeave={() => setActive(null)}
                className="absolute bottom-0 flex h-full w-[7px] -translate-x-1/2 items-end justify-center transition-[left] duration-1000 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
                style={{ left: `${lit > 0 ? at(s.value) : 0}%`, zIndex: on ? 1 : 0 }}
              >
                <i className="w-[3px] rounded-t-full transition-[height,background] duration-300" style={{ height: on ? "100%" : "52%", background: on ? "#fff3d6" : MAP_RAMP[Math.max(1, level(s.key))] }} />
              </span>
            );
          })}
        </div>
        <p className="mt-1.5 flex justify-between gap-4"><span>{STATES[lowest.key]}, {compact(lowest.value)}</span><span className="text-right">{STATES[highest.key]}, {compact(highest.value)}</span></p>
      </div>
    </Panel>
  );
}
