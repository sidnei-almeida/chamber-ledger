"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { INDEX_NAMES, INDEXES, isIndex, type Index } from "./prices";

/** View settings live in the URL, so every view can be shared as a link. */
const EVENT = "urlchange";

function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(EVENT, notify);
  };
}

export function useUrlParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const update = useCallback((changes: Record<string, string | null>, push = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const url = `${window.location.pathname}${next.size ? `?${next}` : ""}${window.location.hash}`;
    window.history[push ? "pushState" : "replaceState"](window.history.state, "", url);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [params, update] as const;
}

const INDEX_KEY = "price-index";
/** The index in the URL. A link without one gets the reader's last choice, kept in their browser. */
export function useIndex([params, update]: ReturnType<typeof useUrlParams>) {
  const asked = params.get("index");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("index")) return;
    try {
      const kept = localStorage.getItem(INDEX_KEY);
      if (isIndex(kept) && kept !== INDEXES[0]) update({ index: kept });
    } catch { /* Storage can be blocked. */ }
  }, [asked, update]);
  const choose = useCallback((index: Index, changes: Record<string, string | null> = {}) => {
    try { localStorage.setItem(INDEX_KEY, index); } catch { /* Storage can be blocked. */ }
    update({ ...changes, index });
  }, [update]);
  return [isIndex(asked) ? asked : INDEXES[0], choose] as const;
}

export type Lang = "pt" | "en";

function createSettings(lang: Lang, real: boolean, index: Index) {
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const compact = new Intl.NumberFormat(locale, {
    style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1, minimumFractionDigits: 0,
  });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return {
    lang,
    real,
    index,
    indexName: INDEX_NAMES[index],
    t: (pt: string, en: string) => (lang === "pt" ? pt : en),
    money: (value: number) => money.format(value),
    compact: (value: number) => compact.format(value),
    number: (value: number) => number.format(value),
    percent: (value: number, signed = false) =>
      `${signed && value > 0 ? "+" : value < 0 ? "−" : ""}${number.format(Math.abs(value))}%`,
    month: (month: number, style: "short" | "long" = "short") =>
      new Date(2024, month - 1, 1).toLocaleDateString(locale, { month: style }).replace(".", ""),
    date: (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale),
  };
}

export type Settings = ReturnType<typeof createSettings>;
const SettingsContext = createContext<Settings>(createSettings("pt", false, INDEXES[0]));
export const useSettings = () => useContext(SettingsContext);

export function SettingsProvider({ lang, real, index, children }: { lang: Lang; real: boolean; index: Index; children: React.ReactNode }) {
  const value = useMemo(() => createSettings(lang, real, index), [lang, real, index]);
  return <SettingsContext value={value}>{children}</SettingsContext>;
}
