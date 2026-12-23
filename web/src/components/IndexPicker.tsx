"use client";

import { scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSettings } from "@/lib/settings";
import { Count, useEntrance, useTween } from "./motion";
import { Fade, useScale, useSize } from "./ui";

/** `values`: what R$ 100 from the first month were worth in each month since, up to the last published one. */
export type IndexOption<T> = { value: T; name: string; title: string; source: string; text: string; values: number[] };
type Props<T> = { value: T; options: IndexOption<T>[]; from: number; onChange: (value: T) => void };

/** The measure behind "today's money". Opens beside the button where there is room, and always inside the window. */
export function IndexPicker<T extends string>(props: Props<T>) {
  const { t } = useSettings();
  const id = useId(), scale = useScale();
  const button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const chosen = props.options.find((o) => o.value === props.value)!;
  const place = () => {
    const from = button.current!.getBoundingClientRect(), style = panel.current!.style, gap = 12;
    const width = Math.min(600 * scale, innerWidth - 2 * gap), beside = from.right + 2 * gap + width + gap < innerWidth;
    const bottom = Math.max(gap, innerHeight - from.bottom), top = Math.max(gap, Math.min(from.bottom + 8, innerHeight - 690));
    style.width = `${width}px`;
    style.left = `${beside ? from.right + 2 * gap : Math.max(gap, Math.min(from.left, innerWidth - width - gap))}px`;
    style.inset = beside ? `auto auto ${bottom}px ${style.left}` : `${top}px auto auto ${style.left}`;
    style.maxHeight = `${innerHeight - gap - (beside ? bottom : top)}px`;
  };
  return (
    <>
      <button
        ref={button} type="button" popoverTarget={id} aria-haspopup="dialog" aria-expanded={open}
        className="group flex w-full items-end justify-between gap-2 border-l border-line py-[calc(5*var(--u))] pl-3.5 text-left focus-visible:-outline-offset-2"
      >
        <span className="min-w-0">
          <span className="block text-[length:calc(12*var(--u))] whitespace-nowrap text-muted transition-colors group-hover:text-ink group-aria-expanded:text-ink">{t("Corrigido pelo", "Adjusted by")}</span>
          <span className="flex items-center gap-2 font-display text-[length:calc(25*var(--u))] leading-[1.1] font-medium whitespace-nowrap">
            {chosen.name}
            <svg width="6" height="10" viewBox="0 0 6 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="shrink-0 text-muted transition-[translate,color] duration-300 group-hover:translate-x-1 group-hover:text-light group-aria-expanded:translate-x-1 group-aria-expanded:text-light" aria-hidden><path d="m1 1 4 4-4 4" /></svg>
          </span>
        </span>
        <Spark values={chosen.values} highest={Math.max(...props.options.flatMap((o) => o.values))} />
      </button>
      <div
        ref={panel} id={id} popover="auto" role="dialog" aria-label={t("Medida da correção", "Measure of the adjustment")}
        // The content enters before the first frame, so that the chart starts when the reader sees it.
        onBeforeToggle={(e) => { const opening = e.newState === "open"; if (opening) place(); flushSync(() => setOpen(opening)); }}
        className="hint fixed m-0 overflow-y-auto rounded-md border border-line bg-surface text-ink shadow-[0_32px_80px_-12px_rgb(0_0_0),inset_0_1px_0_rgb(255_243_214/0.06)]"
      >
        {open && <Choices {...props} close={() => panel.current?.hidePopover()} />}
      </div>
    </>
  );
}

/** The chosen line in miniature, on the same scale for every measure. */
function Spark({ values, highest }: { values: number[]; highest: number }) {
  const k = useScale(), width = 50 * k, height = 30 * k;
  // Twice a year is enough at this size, and one length lets a line turn into another.
  const shown = useTween(Array.from({ length: 34 }, (_, i) => values[Math.round((i / 33) * (values.length - 1))]), { duration: 900 });
  const x = scaleLinear([0, 33], [2 * k, width - 4 * k]), y = scaleLinear([100, highest], [height - 3 * k, 4 * k]);
  return (
    <svg width={width} height={height} className="mb-0.5 shrink-0 overflow-visible" aria-hidden>
      <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke="var(--color-line)" />
      <path d={line<number>().x((_, i) => x(i)).y((v) => y(Math.max(100, v))).curve(curveMonotoneX)(shown)!} fill="none" stroke="var(--color-light)" strokeWidth={1.6 * k} strokeLinecap="round" className="opacity-75 transition-opacity group-hover:opacity-100 group-aria-expanded:opacity-100" />
      <circle cx={x(33)} cy={y(Math.max(100, shown[33]))} r={2.6 * k} fill="var(--color-light)" />
    </svg>
  );
}

/** One figure, its line among the others, and the six names. Pointing at a name previews it; a click chooses it. */
function Choices<T extends string>({ value, options, from, onChange, close }: Props<T> & { close: () => void }) {
  const { t, money, month } = useSettings();
  const [preview, setPreview] = useState<T | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const shown = options.find((o) => o.value === (preview ?? value))!;
  const i = at === null ? null : Math.min(at, shown.values.length - 1);
  const amount = i === null ? shown.values[shown.values.length - 1] : shown.values[i];
  return (
    <>
      <header className="flex items-start justify-between gap-6 px-[calc(24*var(--u))] pt-[calc(20*var(--u))]">
        <div className="min-w-0">
          <p className="text-[length:calc(13*var(--u))] text-muted">
            {t(`R$ 100 de janeiro de ${from}`, `R$100 from January ${from}`)}{" "}
            {i === null ? t("valem hoje", "are worth today") : t(`valiam em ${month((i % 12) + 1)} de ${from + Math.floor(i / 12)}`, `were worth in ${month((i % 12) + 1)} ${from + Math.floor(i / 12)}`)}
          </p>
          <p className="mt-1.5 font-display text-[length:calc(62*var(--u))] leading-[0.95] font-medium">
            {i === null ? <Count value={amount} format={money} /> : money(amount)}
          </p>
        </div>
        <button type="button" onClick={close} aria-label={t("Fechar", "Close")} className="-mt-1 -mr-2 rounded-md p-2 text-muted transition-colors hover:text-ink">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden><path d="m2 2 10 10M12 2 2 12" /></svg>
        </button>
      </header>
      <Paths options={options} shown={shown} from={from} at={i} onPoint={setAt} />
      <div role="group" aria-label={t("Medidas", "Measures")} onPointerLeave={() => setPreview(null)} className="grid grid-cols-3 gap-px border-y border-line bg-line sm:grid-cols-6">
        {options.map((o) => (
          <button
            key={o.value} type="button" aria-pressed={o.value === value} onClick={() => { setPreview(null); onChange(o.value); }}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setPreview(o.value); }} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setPreview(o.value); }} onBlur={() => setPreview(null)}
            className="group relative bg-surface px-[calc(13*var(--u))] pt-[calc(12*var(--u))] pb-[calc(10*var(--u))] text-left transition-colors hover:bg-raised focus-visible:-outline-offset-2 aria-pressed:bg-raised"
          >
            <span className="absolute inset-x-0 -top-px h-[2px] origin-left scale-x-0 bg-light transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-aria-pressed:scale-x-100" />
            <span className="block text-[length:calc(12.5*var(--u))] whitespace-nowrap text-muted transition-colors group-hover:text-ink group-aria-pressed:font-semibold group-aria-pressed:text-ink">{o.name}</span>
            <span className="mt-0.5 block font-display text-[length:calc(22*var(--u))] leading-tight font-medium text-muted transition-colors group-hover:text-ink group-aria-pressed:text-ink">{money(o.values[o.values.length - 1])}</span>
          </button>
        ))}
      </div>
      {/* All the texts share one place, so the panel keeps its height. */}
      <div className="grid px-[calc(24*var(--u))] pt-[calc(16*var(--u))]" aria-live="polite">
        {options.map((o) => (
          <div key={o.value} aria-hidden={o !== shown} className={`col-start-1 row-start-1 transition-opacity duration-300 ${o === shown ? "" : "invisible opacity-0"}`}>
            <p className="font-display text-[length:calc(23*var(--u))] leading-tight font-medium text-balance">{o.title}</p>
            <p className="mt-1.5 text-[length:calc(13.5*var(--u))] leading-relaxed text-muted"><span className="text-ink">{o.source}.</span> {o.text}</p>
          </div>
        ))}
      </div>
      <p className="px-[calc(24*var(--u))] pt-[calc(12*var(--u))] pb-[calc(18*var(--u))] text-[length:calc(11.5*var(--u))] text-muted">{t("Séries públicas do Banco Central. A escolha fica guardada neste navegador.", "Public series from the Central Bank. Your choice is kept in this browser.")}</p>
    </>
  );
}

/** Every measure starts at the same R$ 100. The light moves to the line of the one in view. */
function Paths<T>({ options, shown, from, at, onPoint }: { options: IndexOption<T>[]; shown: IndexOption<T>; from: number; at: number | null; onPoint: (i: number | null) => void }) {
  const { t, money } = useSettings();
  const id = useId(), k = useScale(), p = useEntrance(1500);
  const [ref, width, height] = useSize<HTMLDivElement>([600, 190]);
  const months = Math.max(...options.map((o) => o.values.length));
  // One length for all, so that a line can turn into another.
  const values = useTween(Array.from({ length: months }, (_, i) => shown.values[Math.min(i, shown.values.length - 1)]), { from: options[0].values.map(() => 100), duration: 800 });
  const left = 24 * k, right = width - 24 * k, top = 14 * k, bottom = height - 26 * k;
  const x = scaleLinear([0, months - 1], [left, right]), y = scaleLinear([100, Math.max(...options.flatMap((o) => o.values))], [bottom - 6 * k, top]);
  const path = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX);
  const under = area<number>().x((_, i) => x(i)).y0(bottom).y1((v) => y(v)).curve(curveMonotoneX);
  const dot = at ?? Math.min(months - 1, Math.round(p * (months - 1)));
  const years = Array.from({ length: Math.ceil(months / 12) }, (_, i) => i).filter((i) => i % 4 === 0);
  return (
    <div ref={ref} className="relative mt-1 h-[calc(190*var(--u))]">
      <svg
        width={width} height={height} role="img" className="absolute inset-0 block touch-pan-y"
        aria-label={`${shown.name}: ${t(`de R$ 100 em ${from} a ${money(shown.values[shown.values.length - 1])} hoje`, `from R$100 in ${from} to ${money(shown.values[shown.values.length - 1])} today`)}`}
        onPointerMove={(e) => onPoint(Math.round(Math.min(months - 1, Math.max(0, x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)))))}
        onPointerLeave={() => onPoint(null)}
      >
        <defs>
          <clipPath id={`${id}-reach`}><rect width={left + (width - left) * p} height={height} /></clipPath>
          <filter id={`${id}-glow`} x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation={6 * k} /></filter>
          <Fade id={`${id}-fade`} color="var(--color-light)" from={0.2} />
        </defs>
        {years.map((n) => (
          <g key={n}>
            <line x1={x(n * 12)} x2={x(n * 12)} y1={top} y2={bottom} stroke="var(--color-grid)" />
            <text x={x(n * 12)} y={height - 8 * k} textAnchor={n ? "middle" : "start"} className="fill-muted text-[length:calc(11.5*var(--u))]">{from + n}</text>
          </g>
        ))}
        <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--color-line)" />
        <g clipPath={`url(#${id}-reach)`} fill="none" strokeLinejoin="round" strokeLinecap="round">
          {options.map((o) => <path key={o.name} d={path(o.values)!} stroke="var(--color-faint)" strokeWidth={1.3 * k} />)}
          <path d={under(values)!} fill={`url(#${id}-fade)`} />
          <path d={path(values)!} stroke="var(--color-light)" strokeWidth={5 * k} opacity={0.4} filter={`url(#${id}-glow)`} />
          <path d={path(values)!} stroke="var(--color-light)" strokeWidth={2.4 * k} />
        </g>
        {at !== null && <line x1={x(dot)} x2={x(dot)} y1={top} y2={bottom} stroke="var(--color-muted)" opacity={0.5} />}
        <circle cx={x(dot)} cy={y(values[dot])} r={4.5 * k} fill="var(--color-light)" stroke="var(--color-surface)" strokeWidth={2} />
      </svg>
    </div>
  );
}
