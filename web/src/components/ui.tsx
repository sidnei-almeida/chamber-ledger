"use client";

import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";

export function useWidth<T extends HTMLElement>(initial: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-md border border-line bg-page p-0.5">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className="rounded-[4px] px-3 py-1.5 max-sm:px-2 text-[13px] whitespace-nowrap text-muted transition-colors hover:text-ink aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgb(20_33_27/0.14)]"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Select({ label, value, options, onChange }: {
  label: string; value: string; options: [string, string][]; onChange: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 max-w-full rounded-md border border-line bg-white px-2.5 text-[13px] text-ink"
    >
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  );
}

type Table = { head: string[]; rows: (string | number)[][] };

/** A chart with its title and a table view of the same numbers. */
export function Panel({ title, note, actions, table, className = "", children }: {
  title: string; note?: React.ReactNode; actions?: React.ReactNode; table?: Table; className?: string; children: React.ReactNode;
}) {
  const { t } = useSettings();
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`flex min-w-0 flex-col rounded-lg border border-line bg-white p-5 sm:p-6 ${className}`}>
      <header className={`mb-5 flex items-start justify-between gap-x-6 gap-y-3 ${actions ? "flex-wrap" : ""}`}>
        <div className="max-w-2xl min-w-0 flex-1 basis-72">
          <h3 className="text-[17px] leading-snug font-semibold tracking-[-0.01em] text-balance">{title}</h3>
          {note && <p className="mt-1 text-[13px] leading-relaxed text-muted">{note}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 max-sm:shrink">
          {actions}
          {table && (
            <button
              type="button"
              onClick={() => setAsTable(!asTable)}
              className="text-[13px] leading-6 whitespace-nowrap text-muted underline decoration-line underline-offset-4 hover:text-ink"
            >
              {asTable ? t("Ver gráfico", "View chart") : t("Ver tabela", "View table")}
            </button>
          )}
        </div>
      </header>
      {asTable && table ? (
        <div className="max-h-[420px] overflow-auto" tabIndex={0}>
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-white text-left text-muted">
              <tr>{table.head.map((h, i) => <th key={h} className={`border-b border-line py-2 pr-4 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r} className="border-b border-line/60">
                  {row.map((cell, i) => <td key={i} className={`py-1.5 pr-4 ${i ? "text-right" : ""}`}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}

/** Positioned inside a `relative` chart box; flips so that it never leaves it. */
export function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: React.ReactNode }) {
  const flip = x > width / 2;
  return (
    <div
      className="pointer-events-none absolute z-10 w-max max-w-[230px] rounded-md border border-line bg-white px-3 py-2 text-[13px] leading-snug shadow-[0_6px_20px_rgb(20_33_27/0.12)]"
      style={{ left: x, top: y, transform: `translate(${flip ? "calc(-100% - 12px)" : "12px"}, -50%)` }}
    >
      {children}
    </div>
  );
}

export function Key({ color, shape = "line", children }: { color: string; shape?: "line" | "box" | "dot"; children: React.ReactNode }) {
  const size = { line: "h-0.5 w-4", box: "size-2.5 rounded-[2px]", dot: "size-2.5 rounded-full" }[shape];
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-muted">
      <span className={`${size} shrink-0`} style={{ background: color }} />
      {children}
    </span>
  );
}
