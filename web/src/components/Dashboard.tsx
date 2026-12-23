"use client";

import { useEffect, useMemo, useState } from "react";
import { median, newestOf, presidentOf, STATES, termOf, yearsOf, type Deputy, type Overview, type YearDetail } from "@/lib/data";
import { adjustDeputies, adjustOverview, growthOf, INDEX_NAMES, INDEX_TEXTS, INDEXES, type Index } from "@/lib/prices";
import { SettingsProvider, useIndex, useSettings, useUrlParams, type Lang } from "@/lib/settings";
import { Ask } from "./Ask";
import { CeilingUse, PublicityBan } from "./Ceiling";
import { DeputySwarm, Photo, rank, StateMap, type Ranked } from "./Deputies";
import { Government, useExecutive } from "./Government";
import { History } from "./History";
import { IndexPicker } from "./IndexPicker";
import { Logo } from "./Logo";
import { Method } from "./Method";
import { Outlook, TrackRecord } from "./Outlook";
import { Profile } from "./Profile";
import { Story } from "./Story";
import { Terms } from "./Terms";
import { Count } from "./motion";
import { Finder, Hints, Prices, Segmented, Select, YearPicker } from "./controls";
import { Panel, Rows, useScale } from "./ui";

type Params = ReturnType<typeof useUrlParams>;

export function Dashboard({ data }: { data: Overview }) {
  const url = useUrlParams();
  const lang: Lang = url[0].get("lang") === "en" ? "en" : "pt";
  const [index, chooseIndex] = useIndex(url);
  useEffect(() => { document.documentElement.lang = lang === "pt" ? "pt-BR" : "en"; }, [lang]);
  return (
    <SettingsProvider lang={lang} real={url[0].get("prices") === "real"} index={index}>
      <Page original={data} url={url} chooseIndex={chooseIndex} />
    </SettingsProvider>
  );
}

type View = "overview" | "deputies" | "cycle" | "terms" | "forecast" | "ask" | "method";
const ICONS: Record<View, string> = {
  overview: "M3 17V9M8 17V4M13 17v-6M18 17V7",
  deputies: "M7 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 17c0-3 2-5 5-5s5 2 5 5M14 4a3 3 0 0 1 0 5.5M15 12c2.500.4 4 2.200 4 5",
  cycle: "M2 13c3 0 3-8 6-8s3 11 6 11 3-6 5-6",
  terms: "M3 17V8M7 17V5M14 17v-6M18 17V4M10.500 3v15",
  forecast: "M2 15l5-5 4 3M11 13l2.500-3M15 7.500 17 5M14 4h4v4",
  ask: "M3 4h15v10H9l-4 3.500V14H3Z",
  method: "M10.500 18a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15ZM10.500 9.500v4.500M10.500 6.500v.1",
};

/** Older years come from their own file. The page keeps the last one it had until the next arrives. */
function useYear(data: Overview, requested: string) {
  const [loaded, setLoaded] = useState<Record<string, YearDetail>>(() => Object.fromEntries(Object.entries(data.deputies).map(([y, deputies]) => [y, { deputies, stateMedians: data.stateMedians[y] }])));
  const [shown, setShown] = useState(String(newestOf(data)));
  const [failed, setFailed] = useState<string | null>(null);
  const ready = Boolean(loaded[requested]);
  if (ready && shown !== requested) setShown(requested);
  useEffect(() => {
    if (ready) return;
    const request = new AbortController();
    fetch(`/data/years/${requested}.json`, { signal: request.signal })
      .then((r) => (r.ok ? (r.json() as Promise<YearDetail>) : Promise.reject(new Error(String(r.status)))))
      .then((detail) => { setLoaded((all) => ({ ...all, [requested]: detail })); setFailed(null); })
      .catch(() => { if (!request.signal.aborted) setFailed(requested); });
    return () => request.abort();
  }, [requested, ready]);
  const year = ready ? requested : shown;
  return { year, detail: loaded[year], failed: failed === requested };
}

function Page({ original, url: [params, update], chooseIndex }: { original: Overview; url: Params; chooseIndex: ReturnType<typeof useIndex>[1] }) {
  const { t, lang, real, index, date, compact } = useSettings();
  const data = useMemo(() => adjustOverview(original, index), [original, index]);
  const scale = useScale();
  const years = yearsOf(data), newest = String(newestOf(data));
  const asked = params.get("year") ?? "", requested = years.includes(Number(asked)) ? asked : newest;
  const { year, detail, failed } = useYear(original, requested);
  const uf = STATES[params.get("state") ?? ""] ? params.get("state")! : "";
  const deputies = useMemo(() => adjustDeputies(detail.deputies, index), [detail, index]);
  const list = useMemo(() => rank(deputies, real), [deputies, real]);
  const parties = [...new Set(list.map((d) => d.p).filter((p): p is string => Boolean(p)))].sort();
  const party = parties.includes(params.get("party") ?? "") ? params.get("party")! : "";
  const open = deputies.find((d) => String(d.id) === params.get("deputy"));
  const openDeputy = (id: number) => update({ deputy: String(id) });

  const views: Record<View, string> = {
    overview: t("Visão geral", "Overview"), deputies: t("Deputados", "Deputies"), cycle: t("O ciclo", "The cycle"), terms: t("Governos", "Presidents"),
    forecast: t("Previsão", "Forecast"), ask: t("Perguntar", "Ask"), method: t("Como ler", "How to read"),
  };
  const view: View = Object.hasOwn(views, params.get("view") ?? "") ? (params.get("view") as View) : "overview";


  const federal = params.get("who") === "federal";
  const executive = useExecutive(view === "terms" && federal);
  const updated = view === "terms" && federal ? executive.data?.updated : data.generated;

  const byYear = view === "overview" || view === "deputies", byPrice = byYear || view === "cycle", byIndex = byPrice || view === "terms";
  const amounts = (y: number, adjusted: boolean) => {
    const [latest, last] = data.lastComplete;
    return data.monthly.filter((p) => p.y === y && (y < latest || p.m <= last)).map((p) => (adjusted ? p.r : p.v));
  };
  const average = (y: number, adjusted: boolean) => { const list = amounts(y, adjusted); return list.reduce((sum, v) => sum + v, 0) / list.length; };
  // The cycle covers every year, so its example is the first full one, where inflation weighs most.
  const sample = byYear ? Number(year) : 2010;
  const picker = byIndex && (
    <IndexPicker<Index>
      value={index} onChange={(key) => chooseIndex(key, byPrice ? { prices: "real" } : {})}
      from={2010} options={INDEXES.map((key) => { const { title, source, text } = INDEX_TEXTS[key]; return { value: key, name: INDEX_NAMES[key], title: t(...title), source: t(...source), text: t(...text), values: growthOf(original, key, 2010) }; })}
    />
  );
  const filters = (
    <>
      {byYear && (
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <YearPicker
            value={requested} onChange={(v) => update({ year: v === newest ? null : v })}
            years={years.map((y) => {
              const months = amounts(y, real);
              return { year: String(y), months: Array.from({ length: 12 }, (_, i) => months[i] ?? 0), term: presidentOf(termOf(y)), hint: `${t("média por mês em", "monthly average in")} ${y}|${compact(average(y, real))}` };
            })}
          />
          {failed && <p role="alert" className="-mt-3 text-[length:calc(12*var(--u))] text-ink">{t(`Não foi possível abrir ${requested}. A tela ainda mostra ${year}.`, `${requested} could not be opened. The page still shows ${year}.`)}</p>}
        </div>
      )}
      {byPrice ? (
        <Prices
          real={real} onChange={(on) => update({ prices: on ? "real" : null })}
          nominal={compact(average(sample, false))} adjusted={compact(average(sample, true))}
          caption={t(`Média por mês em ${sample}`, `Monthly average in ${sample}`)}
        >{picker}</Prices>
      ) : picker}
    </>
  );
  const count = (match: (d: Ranked) => boolean) => String(list.filter(match).length);
  const languages = (
    <div role="group" aria-label="Idioma / Language" className="flex gap-3 text-[length:calc(12*var(--u))]">
      {([["pt", "PT", "Português"], ["en", "EN", "English"]] as const).map(([key, text, name]) => (
        <button
          key={key} type="button" aria-label={name} data-hint={name} aria-pressed={key === lang} onClick={() => update({ lang: key === "en" ? key : null })}
          className="border-b-2 border-transparent pb-0.5 font-medium text-muted transition-colors hover:text-ink aria-pressed:border-light aria-pressed:text-ink"
        >{text}</button>
      ))}
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:flex-row lg:overflow-hidden">
      <aside className="flex shrink-0 flex-col border-line max-lg:border-b lg:w-[calc(204*var(--u))] lg:border-r">
        <div className="flex items-center justify-between px-5 pt-4 pb-3 lg:pt-5 lg:pb-8">
          <Logo size={16 * scale} />
          <span className="lg:hidden">{languages}</span>
        </div>
        {/* On short screens this part scrolls, and the language switch below stays in reach. */}
        <div className="flex min-h-0 flex-col lg:flex-1 lg:overflow-y-auto">
          <nav className="flex shrink-0 lg:flex-col lg:gap-0.5 lg:px-2.5 no-scrollbar max-lg:overflow-x-auto max-lg:px-3" aria-label={t("Telas", "Views")}>
            {(Object.keys(views) as View[]).map((key) => (
              <button
                key={key} type="button" aria-current={key === view ? "page" : undefined}
                onClick={() => update({ view: key === "overview" ? null : key }, true)}
                className="flex items-center gap-3 px-3 py-2.5 text-left lg:[@media(max-height:800px)]:py-1.5 text-[length:calc(14*var(--u))] whitespace-nowrap text-muted transition-colors hover:text-ink aria-[current]:text-ink lg:rounded-md lg:aria-[current]:bg-raised max-lg:border-b-2 max-lg:border-transparent max-lg:aria-[current]:border-light"
              >
                <svg width="21" height="21" viewBox="0 0 21 21" fill="none" stroke={key === view ? "var(--color-light)" : "currentColor"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 max-lg:hidden" aria-hidden><path d={ICONS[key]} /></svg>
                {views[key]}
              </button>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-6 px-5 pt-6 pb-6 empty:hidden max-lg:hidden [@media(max-height:800px)]:gap-3 [@media(max-height:800px)]:pt-2 [@media(max-height:800px)]:pb-2.5">{filters}</div>
        </div>
        <div className="shrink-0 px-5 pb-5 max-lg:hidden">
          <div className="border-t border-line pt-4 text-[length:calc(12*var(--u))] leading-relaxed text-muted">
            <p>{t("Projeto independente, com dados abertos da Câmara e do governo federal.", "An independent project, with open data from the Chamber and the federal government.")}</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span data-hint={t("Última atualização dos dados", "Last data update")}>{updated && date(updated)}</span>
              {languages}
            </div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-[60px] flex-wrap items-center gap-2.5 px-4 py-3 lg:px-5">
          <h1 className="mr-auto text-[length:calc(15*var(--u))] font-semibold">{views[view]}</h1>
          {view === "terms" && (
            <Segmented label={t("Quem gasta", "Who spends")} value={federal ? "federal" : "chamber"} onChange={(v) => update({ who: v === "federal" ? v : null })}
              options={[["chamber", t("Deputados", "Deputies")], ["federal", t("Governo federal", "Federal government")]]} />
          )}
          {view === "deputies" && (
            <>
              <Select label={t("Estado", "State")} value={uf} onChange={(v) => update({ state: v })}
                options={[{ value: "", text: t("Todos os estados", "All states") }, ...Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([key, text]) => ({ value: key, text, detail: count((d) => d.uf === key) }))]} />
              <Select label={t("Partido", "Party")} value={party} onChange={(v) => update({ party: v })}
                options={[{ value: "", text: t("Todos os partidos", "All parties") }, ...parties.map((p) => ({ value: p, text: p, detail: count((d) => d.p === p) }))]} />
              <Finder<Deputy>
                label={t("Buscar deputado", "Find a deputy")} empty={t("Ninguém com esse nome neste ano.", "No one with that name this year.")}
                find={(query) => deputies.filter((d) => plain(d.n).includes(plain(query.trim()))).slice(0, 6)} keyOf={(d) => d.id} onPick={(d) => openDeputy(d.id)}
                render={(d) => <><Photo deputy={d} size={30} /><span className="min-w-0 flex-1 truncate">{d.n}</span><span className="text-[length:calc(12*var(--u))] text-muted">{d.p}-{d.uf}</span></>}
              />
            </>
          )}
          {byIndex && <div className="flex w-full items-end gap-6 lg:hidden">{filters}</div>}
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4 lg:px-5 lg:pb-5">
          {view === "overview" && (
            <div className="flex flex-1 flex-col gap-3 lg:min-h-[600px]">
              <Figures data={data} year={Number(year)} list={list} />
              <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(320px,31%)]">
                <Story data={data} />
                <div className="grid min-h-0 gap-3 lg:grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  <Categories data={data} year={year} />
                  <Outlook data={data} brief />
                </div>
              </div>
            </div>
          )}
          {view === "deputies" && (
            <div className="grid flex-1 gap-3 lg:min-h-[560px] lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
              <StateMap list={list} uf={uf} onSelect={(v) => update({ state: v })} />
              <DeputySwarm list={list} uf={uf} party={party} onOpen={openDeputy} />
            </div>
          )}
          {view === "cycle" && (
            <div className="grid flex-1 gap-3 lg:min-h-[680px] lg:grid-cols-12 lg:grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <History data={data} />
              <CeilingUse data={data} />
              <PublicityBan data={data} />
            </div>
          )}
          {view === "terms" && (federal ? <Government data={original} executive={executive} url={[params, update]} /> : <Terms data={data} url={[params, update]} />)}
          {view === "forecast" && (
            <div className="grid flex-1 gap-3 lg:min-h-[520px] lg:grid-cols-12">
              <Outlook data={data} />
              <TrackRecord data={data} />
            </div>
          )}
          {/* Kept in place while hidden, so that changing views does not lose the conversation. */}
          <div className={view === "ask" ? "flex min-h-0 flex-1 flex-col" : "hidden"}><Ask data={data} /></div>
          {view === "method" && <Method data={data} />}
        </div>
      </main>
      <Hints />
      {open && (
        <Profile key={open.id} deputy={open} year={year} gap={list.find((d) => d.id === open.id)?.gap ?? null} data={data} medians={(open.uf && detail.stateMedians[open.uf]) || []} onClose={() => update({ deputy: null })} />
      )}
    </div>
  );
}

function Figures({ data, year, list }: { data: Overview; year: number; list: Ranked[] }) {
  const { t, real, compact, percent, month } = useSettings();
  const [latest, last] = data.lastComplete;
  const until = year === latest ? last : 12;
  const value = (y: number) => data.monthly.filter((p) => p.y === y && p.m <= until).reduce((sum, p) => sum + (real ? p.r : p.v), 0);
  // 2009 is not a full year, so 2010 has nothing to be compared with.
  const against = year > yearsOf(data)[0] ? `, ${percent(100 * (value(year) / value(year - 1) - 1), true)} ${t("contra", "against")} ${year - 1}` : "";
  const typical = median(list.map((d) => d.avg));
  const ceiling = data.ceiling.years.find((c) => c.y === year) ?? data.ceiling.years[data.ceiling.years.length - 1];
  return (
    <dl className="grid shrink-0 grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
      {([
        [value(year), compact, until < 12 ? t(`de janeiro a ${month(until, "long")} de ${year}`, `January to ${month(until, "long")} ${year}`) + against : t(`em ${year}`, `in ${year}`) + against],
        [typical, compact, t("por mês, o gasto de um deputado típico", "a month, a typical deputy's spending")],
        [ceiling.median, percent, t(`do teto usado pelo deputado típico em ${ceiling.y}`, `of the ceiling used by the typical deputy in ${ceiling.y}`)],
        [data.accuracy[0].model, percent, t(`de erro ao prever o mês seguinte. Repetir o mês anterior erra ${percent(data.accuracy[0].naive)}`, `error when forecasting the next month. Repeating the last month misses by ${percent(data.accuracy[0].naive)}`)],
      ] as [number, (value: number) => string, string][]).map(([figure, format, text], i) => (
        <div key={i} className="flex flex-col bg-surface px-4 py-3 xl:flex-row xl:items-center xl:gap-4 xl:px-5">
          <dt className="order-2 text-[length:calc(12.5*var(--u))] leading-snug text-muted">{text}</dt>
          <dd className="font-display text-[clamp(36px,3.2vw,74px)] leading-none font-medium whitespace-nowrap"><Count value={figure} format={format} /></dd>
        </div>
      ))}
    </dl>
  );
}

function Categories({ data, year }: { data: Overview; year: string }) {
  const { t, lang, real, compact, money, percent } = useSettings();
  const rows = data.categories
    .map((c) => ({ name: c[lang], key: c.key, value: c.years[year]?.[real ? 1 : 0] ?? 0 }))
    .sort((a, b) => Number(a.key === "other") - Number(b.key === "other") || b.value - a.value);
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  // The chart keeps the ten largest and adds the others up. The table has them all.
  const main = rows.filter((r) => r.key !== "other").slice(0, 10), rest = total - main.reduce((sum, r) => sum + r.value, 0);
  const drawn = [...main, { name: t("Outras", "Other"), key: "other", value: rest }];
  return (
    <Panel
      title={t(`${percent(Math.round((100 * rows[0].value) / total))} vai para ${rows[0].name.toLowerCase()}`, `${percent(Math.round((100 * rows[0].value) / total))} goes to ${rows[0].name.toLowerCase()}`)}
      table={{
        head: [t("Categoria", "Category"), t("Gasto", "Spending"), t("Parte do total", "Share")],
        rows: rows.map((r) => [r.name, money(r.value), percent((100 * r.value) / total)]),
        values: rows.map((r) => r.value),
      }}
    >
      {/* Short screens keep the largest ones; the table has them all. */}
      <Rows
        className="[@media(min-width:1024px)_and_(max-height:800px)]:[&>li:nth-child(n+8)]:hidden"
        items={drawn.map((r) => ({ key: r.key, name: r.name, value: r.value, text: compact(r.value), hint: `${percent((100 * r.value) / total)} ${t("do gasto", "of spending")}|${money(r.value)}` }))}
      />
    </Panel>
  );
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
