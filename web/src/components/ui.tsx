"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useSettings } from "@/lib/settings";
import { useDismiss } from "./controls";
import { useEntrance } from "./motion";

/**
 * Watches the size of whatever element holds the ref. A chart leaves the page while its table is
 * open and comes back as a new element, so the ref itself starts and stops the watching.
 */
function useMeasure<T extends HTMLElement>(initial: [number, number], [minWidth, minHeight]: [number, number]) {
  const [size, setSize] = useState(initial);
  const ref = useCallback((element: T | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (element.isConnected) setSize([Math.max(minWidth, Math.round(entry.contentRect.width)), Math.max(minHeight, Math.round(entry.contentRect.height))]);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [minWidth, minHeight]);
  return [ref, size] as const;
}

export function useWidth<T extends HTMLElement>(initial: number) {
  const [ref, [width]] = useMeasure<T>([initial, 0], [260, 0]);
  return [ref, width] as const;
}

const onResize = (notify: () => void) => { addEventListener("resize", notify); return () => removeEventListener("resize", notify); };
/** The same steps as `--u` in globals.css, for sizes computed in charts. */
export const useScale = () => useSyncExternalStore(
  onResize,
  () => (innerWidth >= 2400 && innerHeight >= 1000 ? 1.32 : innerWidth >= 1800 && innerHeight >= 900 ? 1.14 : 1),
  () => 1,
);

/** A fill that is strongest at the line and gone at the ground. */
export function Fade({ id, color, from = 0.42 }: { id: string; color: string; from?: number }) {
  return (
    <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stopColor={color} stopOpacity={from} /><stop offset="1" stopColor={color} stopOpacity={0} />
    </linearGradient>
  );
}

/** Names, a rail with the value as a point of light, and the amount. The rails share a width, so that they compare. */
export function Rows({ items, className = "" }: { items: { key: string; name: string; detail?: string; value: number; text: string; hint?: string; rank?: number }[]; className?: string }) {
  const largest = Math.max(...items.map((item) => Math.abs(item.value)), 1);
  const arrived = useEntrance(50) > 0;
  return (
    <ul className={`grid min-h-0 flex-1 auto-rows-[minmax(min-content,1fr)] grid-cols-[minmax(0,48%)_1fr_auto] gap-x-[calc(12*var(--u))] ${className}`}>
      {items.map((item, i) => (
        <li key={item.key} data-hint={item.hint} className="group col-span-3 grid min-h-[calc(21*var(--u))] grid-cols-subgrid items-center text-[length:calc(13*var(--u))] leading-none">
          <span className="truncate py-0.5">{item.rank && <span className="mr-2.5 inline-block w-[calc(16*var(--u))] text-right text-muted">{item.rank}</span>}{item.name}{item.detail && <span className="mt-[calc(3*var(--u))] block truncate py-0.5 text-[length:calc(11.5*var(--u))] text-muted">{item.detail}</span>}</span>
          <span className="relative mr-1.5 h-px bg-line">
            <span
              className="absolute -top-px left-0 h-[3px] rounded-full bg-linear-to-r from-accent/15 to-light transition-[width] duration-1000 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
              style={{ width: arrived ? `${(100 * Math.abs(item.value)) / largest}%` : 0, transitionDelay: `${i * 55}ms` }}
            >
              <span className="absolute top-1/2 right-0 size-[calc(9*var(--u))] translate-x-1/2 -translate-y-1/2 rounded-full bg-light shadow-[0_0_12px_2px_rgb(242_182_81/0.45)] transition-transform group-hover:scale-140" />
            </span>
          </span>
          <span className="min-w-[calc(66*var(--u))] text-right font-medium">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** For charts that fill the room their panel gives them. The chart must be absolutely positioned. */
export function useSize<T extends HTMLElement>(initial: [number, number]) {
  const [ref, [width, height]] = useMeasure<T>(initial, [200, 120]);
  return [ref, width, height] as const;
}

/** `values` draws a line under each row, as long as its share of the largest one. */
type Table = { head: string[]; rows: React.ReactNode[][]; values?: number[] };

/** A chart with its title, a table view of the same numbers and, if needed, how to read it. */
export function Panel({ title, note, about, actions, table, className = "", children }: {
  title: string; note?: React.ReactNode; about?: React.ReactNode; actions?: React.ReactNode; table?: Table; className?: string; children: React.ReactNode;
}) {
  const { t } = useSettings();
  const [asTable, setAsTable] = useState(false);
  const [reading, setReading] = useState(false);
  const help = useDismiss<HTMLDivElement>(reading, () => setReading(false));
  const tool = "grid size-[calc(28*var(--u))] place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-ink aria-pressed:bg-raised aria-pressed:text-light aria-expanded:bg-raised aria-expanded:text-light";
  return (
    <section className={`panel relative flex min-h-0 min-w-0 flex-col border border-line bg-surface p-4 xl:p-[calc(20*var(--u))] ${className}`}>
      <header className={`mb-3 flex items-start justify-between gap-x-5 gap-y-2 ${actions ? "flex-wrap" : ""}`}>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="font-display text-[length:calc(28*var(--u))] leading-[1.02] font-medium text-balance">{title}</h2>
          {note && <p className="mt-1 text-[length:calc(12.5*var(--u))] leading-snug text-muted">{note}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 max-sm:shrink">
          {actions}
          <div className="flex gap-0.5">
            {about && (
              <div ref={help}>
                <button type="button" className={tool} aria-expanded={reading} aria-label={t("Como ler", "How to read")} data-hint={t("Como ler", "How to read")} onClick={() => setReading(!reading)}>
                  <Icon d="M8 14.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM8 7.300v3.700M8 4.900v.1" />
                </button>
                {reading && (
                  <div className={`${GLASS} pop absolute right-4 left-4 z-20 mt-2 px-5 py-4 text-[length:calc(13*var(--u))] leading-relaxed text-ink/90`}>
                    <strong className="mb-1 block font-display text-[length:calc(19*var(--u))] leading-tight font-medium text-ink">{t("Como ler", "How to read")}</strong>{about}
                  </div>
                )}
              </div>
            )}
            {table && (
              <button type="button" className={tool} aria-pressed={asTable} aria-label={asTable ? t("Gráfico", "Chart") : t("Tabela", "Table")} data-hint={asTable ? t("Ver o gráfico", "View the chart") : t("Ver a tabela", "View the table")} onClick={() => setAsTable(!asTable)}>
                <Icon d={asTable ? "M2 13.500 6 8l3 2.500 5-7M2 2v12h12" : "M2 3h12v10H2ZM2 6.500h12M2 9.700h12M6.500 6.500V13"} />
              </button>
            )}
          </div>
        </div>
      </header>
      {asTable && table ? (
        <div className="min-h-0 flex-1 overflow-auto max-lg:max-h-[420px]" tabIndex={0}>
          <table className="w-full text-[length:calc(13*var(--u))]">
            <thead className="sticky top-0 bg-surface text-left text-muted">
              <tr>{table.head.map((h, i) => <th key={h} className={`border-b border-line py-2 pr-4 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr
                  key={r} className="ledger-row border-b border-line/60 transition-colors hover:bg-raised"
                  style={{ animationDelay: `${Math.min(r, 24) * 28}ms`, backgroundSize: `${table.values ? (100 * Math.abs(table.values[r])) / Math.max(...table.values.map(Math.abs), 1) : 0}% 1px` }}
                >
                  {row.map((cell, i) => <td key={i} className={`py-[calc(8*var(--u))] pr-4 ${i ? "text-right" : "font-medium"}`}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}

const GLASS = "rounded-md border border-line bg-[#0f1214]/94 shadow-[0_24px_60px_-12px_rgb(0_0_0/0.95),inset_0_1px_0_rgb(255_243_214/0.07)] backdrop-blur-xl";

function Icon({ d }: { d: string }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
}

/** The corner button of whatever opens over the page. Its cross lines up with the content's edge. */
export function Close({ onClick }: { onClick: () => void }) {
  const { t } = useSettings();
  return (
    <button type="button" onClick={onClick} aria-label={t("Fechar", "Close")} className="-mt-1 -mr-2 shrink-0 rounded-md p-2 text-muted transition-colors hover:text-ink">
      <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="size-[calc(14*var(--u))]" aria-hidden><path d="m2 2 10 10M12 2 2 12" /></svg>
    </button>
  );
}

let pressedWith = "";
/**
 * On a touch screen the first tap is for reading, so a click on a chart does not act there. The click
 * itself does not tell: Safari says that a finger is a mouse.
 */
export const byTouch = () => pressedWith === "touch";

/**
 * For charts that show what is under the pointer. `at` gets the distance from the left edge. A tap
 * points too, and what it shows stays until the reader touches something else.
 */
export function pointing(at: (px: number) => void, away: () => void) {
  const point = (e: React.PointerEvent<SVGSVGElement>) => at(e.clientX - e.currentTarget.getBoundingClientRect().left);
  return {
    onPointerMove: point,
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      pressedWith = e.pointerType;
      point(e);
      const chart = e.currentTarget;
      if (e.pointerType === "touch") document.addEventListener("pointerdown", (next) => { if (!chart.contains(next.target as Node)) away(); }, { once: true, capture: true });
    },
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType !== "touch") away(); },
    onPointerCancel: away,
    onBlur: away,
  };
}

export type Detail = { name: string; value: string; color?: string; strong?: boolean };

/**
 * What the pointer is on: when or who, the figure, and the numbers around it.
 * Positioned inside a `relative` chart box; flips so that it never leaves it.
 */
export function Tooltip({ x, y, width, title, figure, unit, details = [], lead, children }: {
  x: number; y: number; width: number; title: string; figure: string; unit?: string; details?: (Detail | false | null | undefined)[]; lead?: React.ReactNode; children?: React.ReactNode;
}) {
  const flip = x > width / 2;
  const beside = Math.round(x);
  const rows = details.filter((d): d is Detail => Boolean(d));
  return (
    <div
      className={`${GLASS} tooltip pointer-events-none absolute top-0 left-0 z-20 w-max max-w-[min(calc(290*var(--u)),80vw)] min-w-[calc(180*var(--u))] text-[length:calc(12.5*var(--u))] leading-snug transition-transform duration-150 ease-out`}
      // Percentages are of its own size. On a phone it covers the point rather than leave the chart.
      style={{ transform: `translate(max(0px, min(${flip ? `${beside - 16}px - 100%` : `${beside + 16}px`}, ${Math.round(width)}px - 100%)), calc(${Math.round(y)}px - 50%))` }}
    >
      <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
        {lead}
        <div>
          <p className="text-muted first-letter:uppercase">{title}</p>
          <p className="mt-0.5 font-display text-[length:calc(29*var(--u))] leading-none font-medium whitespace-nowrap text-ink">{figure}{unit && <span className="ml-1.5 font-sans text-[length:calc(12.5*var(--u))] text-muted">{unit}</span>}</p>
        </div>
      </div>
      {children}
      {rows.length > 0 && (
        <dl className="space-y-1.5 border-t border-line/80 px-4 py-2.5">
          {rows.map((d) => (
            <div key={d.name} className="flex items-center gap-2.5">
              {d.color && <i className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: d.color }} />}
              <dt className={d.strong ? "text-ink" : "text-muted"}>{d.name}</dt>
              <dd className="ml-auto pl-5 font-medium text-ink">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function Key({ color, shape = "line", children }: { color: string; shape?: "line" | "box" | "dot"; children: React.ReactNode }) {
  const size = { line: "h-0.5 w-4", box: "size-2.5 rounded-[2px]", dot: "size-2.5 rounded-full" }[shape];
  return (
    <span className="inline-flex items-center gap-2 text-[length:calc(13*var(--u))] text-muted">
      <span className={`${size} shrink-0`} style={{ background: color }} />
      {children}
    </span>
  );
}
