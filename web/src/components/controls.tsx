"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useSettings } from "@/lib/settings";

const MENU = "absolute z-40 overflow-hidden rounded-md border border-line bg-[#0f1214]/95 shadow-[0_24px_60px_-12px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_243_214/0.06)] backdrop-blur-xl";

/** Closes something open when the reader clicks elsewhere or presses Escape. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("pointerdown", away);
    addEventListener("keydown", escape);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", escape); };
  });
  return ref;
}

export type Option = { value: string; text: string; detail?: string };

/** A menu with one choice. Works with the arrows, Home, End, Enter, Escape and by typing the first letters. */
export function Select({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const typed = useRef({ text: "", time: 0 });
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const chosen = Math.max(0, options.findIndex((o) => o.value === value));
  const show = () => { setAt(chosen); setOpen(true); };
  const pick = (i: number) => { onChange(options[i].value); setOpen(false); };
  useEffect(() => { if (open) list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [open, at]);

  const press = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 };
    if (e.key in moves) {
      e.preventDefault();
      if (open) setAt(Math.min(options.length - 1, Math.max(0, moves[e.key]))); else show();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open) pick(at); else show();
    } else if (e.key === "Tab") setOpen(false);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const recent = e.timeStamp - typed.current.time < 700;
      typed.current = { text: (recent ? typed.current.text : "") + e.key.toLowerCase(), time: e.timeStamp };
      const hit = options.findIndex((o) => o.text.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) { setAt(hit); setOpen(true); }
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-list`} aria-haspopup="listbox"
        aria-activedescendant={open ? `${id}-${at}` : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={press}
        className={`flex h-[calc(36*var(--u))] items-center gap-2.5 rounded-md border px-3 text-[length:calc(13*var(--u))] whitespace-nowrap transition-colors ${value ? "border-light/45 text-ink" : "border-line text-muted"} hover:border-muted hover:text-ink aria-expanded:border-light/60 aria-expanded:text-ink`}
      >
        {options[chosen].text}
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden><path d="m1 1 4 4 4-4" /></svg>
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className={`${MENU} pop top-[calc(100%+6px)] left-0 max-h-[min(420px,60vh)] min-w-full overflow-y-auto p-1.5`}>
          {options.map((o, i) => (
            <li
              key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} onPointerMove={() => setAt(i)} onClick={() => pick(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-md py-[calc(7*var(--u))] pr-3 pl-2.5 text-[length:calc(13*var(--u))] whitespace-nowrap ${i === at ? "bg-ink/7 text-ink" : "text-ink/80"}`}
            >
              <span className={`h-3.5 w-[3px] rounded-full ${i === chosen ? "bg-light" : "bg-transparent"}`} />
              <span className="flex-1">{o.text}</span>
              {o.detail && <span className="pl-5 text-[length:calc(12*var(--u))] text-muted">{o.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A search field with its results below. */
export function Finder<T>({ label, empty, find, render, keyOf, onPick }: {
  label: string; empty: string; find: (query: string) => T[]; render: (item: T) => React.ReactNode; keyOf: (item: T) => string | number; onPick: (item: T) => void;
}) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const id = useId();
  const open = query.trim().length > 1;
  const box = useDismiss<HTMLDivElement>(open, () => setQuery(""));
  const found = open ? find(query) : [];
  const pick = (item: T) => { setQuery(""); onPick(item); };
  return (
    <div ref={box} className="relative w-full sm:w-[calc(210*var(--u))]">
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden><circle cx="6.5" cy="6.5" r="4.5" /><path d="m10 10 3.500 3.500" /></svg>
      <input
        type="text" role="combobox" autoComplete="off" spellCheck={false} aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && found.length ? `${id}-${at}` : undefined}
        value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} placeholder={label} aria-label={label}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.min(found.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))); }
          if (e.key === "Enter" && found[at]) pick(found[at]);
        }}
        className="h-[calc(36*var(--u))] w-full rounded-md border border-line bg-transparent pr-3 pl-9 text-[length:calc(13*var(--u))] outline-none transition-colors placeholder:text-muted hover:border-muted focus:border-light/60"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className={`${MENU} pop top-[calc(100%+6px)] right-0 w-[max(100%,calc(300*var(--u)))] max-w-[calc(100vw-32px)] p-1.5`}>
          {found.map((item, i) => (
            <li key={keyOf(item)} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(item)} className={`flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-[length:calc(13*var(--u))] ${i === at ? "bg-ink/7" : ""}`}>{render(item)}</li>
          ))}
          {!found.length && <li className="px-3 py-3 text-[length:calc(13*var(--u))] text-muted">{empty}</li>}
        </ul>
      )}
    </div>
  );
}

/** Views of the same thing: plain words, with a line of light under the current one. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full flex-wrap gap-x-[calc(18*var(--u))]">
      {options.map(([key, text]) => (
        <button
          key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}
          className="relative py-1.5 text-[length:calc(13*var(--u))] whitespace-nowrap text-muted transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:origin-left after:scale-x-0 after:rounded-full after:bg-light after:transition-transform after:duration-300 hover:text-ink aria-pressed:text-ink aria-pressed:after:scale-x-100"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

type YearOption = { year: string; months: number[]; hint: string; term: string };
const IN_VIEW = 5;

/**
 * A carousel of years, each drawn by its twelve months. The chosen one goes to the middle, with two on
 * each side. Moves with the wheel, a swipe, the arrow keys or a click.
 */
export function YearPicker({ value, years, onChange }: { value: string; years: YearOption[]; onChange: (year: string) => void }) {
  const { t } = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const wheel = useRef({ travel: 0, time: 0 });
  const swipe = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  const at = years.findIndex((y) => y.year === value);
  // At both ends the row stops, so that there is never an empty place.
  const first = Math.min(years.length - IN_VIEW, Math.max(0, at - (IN_VIEW >> 1)));
  // Only the years in view share a scale: in today's money, 2010 can be several times 2026.
  const largest = Math.max(...years.slice(first, first + IN_VIEW).flatMap((y) => y.months));
  const go = (to: number) => { const next = years[Math.min(years.length - 1, Math.max(0, to))]; if (next.year !== value) onChange(next.year); };

  useEffect(() => {
    const element = box.current;
    // React's own wheel events cannot stop the page from scrolling.
    const turn = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const state = wheel.current, delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 40 : 1);
      if (e.timeStamp - state.time > 250 || delta * state.travel < 0) state.travel = 0;
      state.time = e.timeStamp;
      state.travel += delta;
      // One notch of a wheel is a year; a touchpad sends many small steps that add up to one.
      if (Math.abs(state.travel) < 40) return;
      const next = years[at + Math.sign(state.travel)];
      state.travel = 0;
      if (next) onChange(next.year);
    };
    element?.addEventListener("wheel", turn, { passive: false });
    return () => element?.removeEventListener("wheel", turn);
  }, [at, years, onChange]);

  return (
    <div
      ref={box} role="group" aria-label={t("Ano. Use a roda do mouse ou as setas.", "Year. Use the mouse wheel or the arrow keys.")} className="min-w-0 touch-pan-y select-none"
      onKeyDown={(e) => {
        const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: years.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        go(to);
        box.current?.querySelectorAll<HTMLElement>("[data-year]")[Math.min(years.length - 1, Math.max(0, to))]?.focus({ preventScroll: true });
      }}
      onPointerDown={(e) => { swipe.current = { x: e.clientX, at, moved: false }; }}
      onPointerMove={(e) => {
        const start = swipe.current;
        if (!start || !e.buttons || !box.current) return;
        const steps = Math.round((start.x - e.clientX) / (box.current.clientWidth / IN_VIEW));
        if (steps) start.moved = true;
        if (start.moved) go(start.at + steps);
      }}
      onClickCapture={(e) => { if (swipe.current?.moved) e.stopPropagation(); swipe.current = null; }}
    >
      <p className="mb-2.5 text-[length:calc(13*var(--u))] font-medium" aria-live="polite">{years[at].term}</p>
      <div className="overflow-hidden">
        <div className="flex transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]" style={{ transform: `translateX(${(-100 / IN_VIEW) * first}%)` }}>
          {years.map((y, i) => {
            const on = i === at, seen = i >= first && i < first + IN_VIEW, far = Math.abs(i - at);
            return (
              <button
                key={y.year} data-year type="button" aria-pressed={on} tabIndex={on ? 0 : -1} aria-hidden={!seen} data-hint={y.hint} onClick={() => go(i)}
                className="group flex shrink-0 flex-col items-stretch gap-1.5 px-[3px] pt-0.5 transition-opacity duration-500" style={{ width: `${100 / IN_VIEW}%`, opacity: on ? 1 : far === 1 ? 0.9 : 0.72 }}
              >
                <span className="flex h-[calc(34*var(--u))] items-end gap-px">
                  {y.months.map((amount, m) => (
                    <span
                      key={m} className={`min-w-0 flex-1 rounded-t-[1px] transition-[background,height] duration-300 ${on ? "bg-light" : "bg-faint group-hover:bg-muted"}`}
                      style={{ height: `${(100 * amount) / largest}%`, transitionDelay: `${on ? m * 18 : 0}ms` }}
                    />
                  ))}
                </span>
                <span className={`text-center text-[length:calc(11.5*var(--u))] transition-colors ${on ? "font-semibold text-ink" : "text-muted group-hover:text-ink"}`}>{y.year}</span>
              </button>
            );
          })}
        </div>
      </div>
      {/* Where these five are among all the years. */}
      <div className="relative mt-2 h-px bg-line" aria-hidden>
        <span className="absolute -top-px h-[2px] bg-light transition-[left] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]" style={{ width: `${100 / years.length}%`, left: `${(100 * at) / years.length}%` }} />
      </div>
    </div>
  );
}

/** The same spending in both kinds of money. The mark slides to the one in use. */
export function Prices({ real, caption, nominal, adjusted, onChange, children }: { real: boolean; caption: string; nominal: string; adjusted: string; onChange: (real: boolean) => void; children: React.ReactNode }) {
  const { t } = useSettings();
  const options: [boolean, string, string][] = [[false, t("Na época", "Back then"), nominal], [true, t("Em dinheiro de hoje", "In today's money"), adjusted]];
  return (
    <div role="group" aria-label={t("Preços", "Prices")} className="min-w-0 flex-1">
      <div className="relative border-l border-line">
        <span aria-hidden className={`absolute -left-px h-1/2 w-[2px] bg-light transition-[top] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${real ? "top-1/2" : "top-0"}`} />
        {options.map(([key, name, amount]) => (
          <button key={name} type="button" aria-pressed={key === real} onClick={() => onChange(key)} className="group block w-full py-[calc(5*var(--u))] pl-3.5 text-left">
            <span className="block text-[length:calc(12*var(--u))] text-muted transition-colors group-hover:text-ink group-aria-pressed:text-ink">{name}</span>
            <span className="block font-display text-[length:calc(25*var(--u))] leading-[1.1] font-medium text-muted/60 transition-colors duration-300 group-hover:text-muted group-aria-pressed:text-ink">{amount}</span>
          </button>
        ))}
      </div>
      {/* Short screens need its room for the choice of index. */}
      <p className="mt-2.5 text-[length:calc(12*var(--u))] leading-snug text-muted lg:[@media(max-height:800px)]:hidden">{caption}</p>
      <div className="lg:[@media(max-height:800px)]:mt-1.5">{children}</div>
    </div>
  );
}

/** One bubble for every element with `data-hint`, in place of the browser's own. "Name|value" puts the value in front. */
export function Hints() {
  const bubble = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    let current: Element | null = null;
    const hide = () => { current = null; bubble.current?.hidePopover(); };
    const show = (e: Event) => {
      const target = (e.target as Element | null)?.closest?.("[data-hint]") ?? null;
      if (target === current) return;
      if (!target || !bubble.current) { hide(); return; }
      current = target;
      setText(target.getAttribute("data-hint")!);
      const box = target.getBoundingClientRect(), style = bubble.current.style;
      const above = box.top > 80;
      style.left = `${Math.min(innerWidth - 130, Math.max(130, box.left + box.width / 2))}px`;
      style.top = `${above ? box.top - 8 : box.bottom + 8}px`;
      style.translate = above ? "-50% -100%" : "-50% 0";
      // Shown again, so that it stays above a dialog opened in the meantime.
      bubble.current.hidePopover();
      bubble.current.showPopover();
    };
    const focus = (e: Event) => { if ((e.target as Element).matches(":focus-visible")) show(e); };
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("click", hide);
    addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("click", hide);
      removeEventListener("scroll", hide, true);
    };
  }, []);
  const [name, value] = text.split("|");
  return (
    <div ref={bubble} popover="manual" className="hint pointer-events-none fixed inset-auto m-0 max-w-[240px] rounded-md border border-line bg-[#0f1214] px-3 py-2 text-center text-[length:calc(12*var(--u))] leading-snug text-muted shadow-[0_14px_36px_-6px_rgb(0_0_0/0.9)]">
      {name}
      {value && <span className="block font-display text-[length:calc(21*var(--u))] leading-tight font-medium text-ink">{value}</span>}
    </div>
  );
}
