"use client";

import { useEffect, useMemo, useState } from "react";
import { isElectionYear, median, STATES, YEARS, type Deputy, type Overview } from "@/lib/data";
import { SettingsProvider, useSettings, useUrlParams, type Lang } from "@/lib/settings";
import { CeilingUse, PublicityBan } from "./Ceiling";
import { DeputySwarm, Photo, rank, StateMap } from "./Deputies";
import { History } from "./History";
import { Outlook, TrackRecord } from "./Outlook";
import { Profile } from "./Profile";
import { Panel, Segmented, Select } from "./ui";

type Params = ReturnType<typeof useUrlParams>;

export function Dashboard({ data }: { data: Overview }) {
  const url = useUrlParams();
  const lang: Lang = url[0].get("lang") === "en" ? "en" : "pt";
  useEffect(() => { document.documentElement.lang = lang === "pt" ? "pt-BR" : "en"; }, [lang]);
  return (
    <SettingsProvider lang={lang} real={url[0].get("prices") === "real"}>
      <Page data={data} url={url} />
    </SettingsProvider>
  );
}

function Page({ data, url: [params, update] }: { data: Overview; url: Params }) {
  const { t, lang, real, date } = useSettings();
  const requested = params.get("year") ?? "";
  const year = data.deputies[requested] ? requested : String(YEARS[0]);
  const uf = STATES[params.get("state") ?? ""] ? params.get("state")! : "";
  const deputies = data.deputies[year];
  const list = useMemo(() => rank(deputies, real), [deputies, real]);
  const parties = [...new Set(list.map((d) => d.p).filter((p): p is string => Boolean(p)))].sort();
  const party = parties.includes(params.get("party") ?? "") ? params.get("party")! : "";
  const open = deputies.find((d) => String(d.id) === params.get("deputy"));
  const openDeputy = (id: number) => update({ deputy: String(id) });

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5 sm:px-8">
          <p className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.015em]">
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden><path d="M2 12a9 9 0 0 0 18 0Z" fill="var(--color-accent)" /><path d="M2 8h18M2 4h18" stroke="var(--color-ink)" strokeWidth="1.6" /></svg>
            Chamber Ledger
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Segmented<"nominal" | "real">
              label={t("Preços", "Prices")} value={real ? "real" : "nominal"}
              onChange={(v) => update({ prices: v === "real" ? v : null })}
              options={[["nominal", t("Valor da época", "Original prices")], ["real", t("Corrigido pelo IPCA", "Inflation-adjusted")]]}
            />
            <Segmented<Lang> label="Idioma / Language" value={lang} onChange={(v) => update({ lang: v === "en" ? v : null })} options={[["pt", "PT"], ["en", "EN"]]} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 pb-20 sm:px-8">
        <Summary data={data} />
        <div className="space-y-5">
          <History data={data} />
          <div className="grid gap-5 lg:grid-cols-5">
            <CeilingUse data={data} />
            <PublicityBan data={data} />
          </div>
          <div className="grid gap-5 lg:grid-cols-5">
            <Outlook data={data} />
            <TrackRecord data={data} />
          </div>
        </div>

        <div className="mt-16 mb-5">
          <h2 className="text-[26px] font-semibold tracking-[-0.02em]">{t("Quem gasta, onde e com o quê", "Who spends, where and on what")}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Segmented label={t("Ano", "Year")} value={year} onChange={(v) => update({ year: v === String(YEARS[0]) ? null : v })} options={YEARS.map((y) => [String(y), String(y)])} />
            <Select label={t("Estado", "State")} value={uf} onChange={(v) => update({ state: v })}
              options={[["", t("Todos os estados", "All states")], ...Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]))]} />
            <Select label={t("Partido", "Party")} value={party} onChange={(v) => update({ party: v })}
              options={[["", t("Todos os partidos", "All parties")], ...parties.map((p): [string, string] => [p, p])]} />
            <Search deputies={deputies} onOpen={openDeputy} />
          </div>
        </div>
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          <StateMap list={list} uf={uf} onSelect={(v) => update({ state: v })} />
          <Categories data={data} year={year} />
        </div>
        <div className="mt-5">
          <DeputySwarm list={list} uf={uf} party={party} onOpen={openDeputy} />
        </div>
        <Method data={data} />
      </main>
      <footer className="border-t border-line bg-white">
        <p className="mx-auto max-w-[1240px] px-4 py-6 text-[13px] text-muted sm:px-8">
          {t("Dados abertos da Câmara dos Deputados. Projeto independente, sem vínculo com a Câmara.", "Open data from Brazil's Chamber of Deputies. An independent project, not affiliated with the Chamber.")}{" "}
          {t("Atualizado em", "Updated on")} {date(data.generated)}.
        </p>
      </footer>
      {open && (
        <Profile key={open.id} deputy={open} year={year} gap={list.find((d) => d.id === open.id)?.gap ?? null} data={data} onClose={() => update({ deputy: null })} />
      )}
    </>
  );
}

function Summary({ data }: { data: Overview }) {
  const { t, real, compact, percent, month, number } = useSettings();
  const [year, last] = data.lastComplete;
  const value = (y: number, from: number, to: number) =>
    data.monthly.filter((p) => p.y === y && p.m >= from && p.m <= to).reduce((sum, p) => sum + (real ? p.r : p.v), 0);
  const current = value(year, 1, last);
  const change = 100 * (current / value(year - 1, 1, last) - 1);
  const dip = (y: number) => 100 * (value(y, 7, 9) / value(y, 3, 5) - 1);
  const years = [...new Set(data.monthly.map((p) => p.y))].filter((y) => y > 2009 && (y < year || last >= 9));
  const electionDip = median(years.filter(isElectionYear).map(dip));
  const normalDip = median(years.filter((y) => !isElectionYear(y)).map(dip));
  const typical = median(rank(data.deputies[year], real).map((d) => d.avg));
  const total = data.monthly.reduce((sum, p) => sum + (real ? p.r : p.v), 0);

  return (
    <div className="grid gap-x-14 gap-y-10 py-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:py-16">
      <div>
        <h1 className="max-w-xl text-[19px] leading-snug text-muted text-balance">
          {t(`Quanto os deputados federais gastaram da cota parlamentar de janeiro a ${month(last, "long")} de ${year}`, `What Brazil's federal deputies spent from their expense allowance, January to ${month(last, "long")} ${year}`)}
        </h1>
        <p className="mt-3 text-[clamp(52px,8vw,92px)] leading-none font-semibold tracking-[-0.045em]">{compact(current)}</p>
        <p className="mt-4 text-[15px] text-muted">
          <strong className="font-semibold text-ink">{percent(change, true)}</strong>{" "}
          {t(`contra o mesmo período de ${year - 1}. Os meses seguintes ainda estão recebendo notas.`, `against the same months of ${year - 1}. Later months are still receiving invoices.`)}
        </p>
      </div>
      <dl className="divide-y divide-line border-y border-line">
        {[
          [compact(typical), t(`por mês é o gasto de um deputado típico em ${year}`, `a month is what a typical deputy spent in ${year}`)],
          [percent(electionDip), t(`é a queda de julho a setembro em ano de eleição geral. Em ano comum, a variação é de ${percent(normalDip, true)}`, `is the July–September change in general-election years. In other years it is ${percent(normalDip, true)}`)],
          [compact(total), t(`gastos desde 2009, em ${number(data.rows / 1e6)} milhões de lançamentos`, `spent since 2009, across ${number(data.rows / 1e6)} million entries`)],
        ].map(([figure, text]) => (
          <div key={text} className="grid grid-cols-[132px_1fr] items-baseline gap-4 py-3.5">
            <dt className="order-2 text-[14px] leading-snug text-muted">{text}</dt>
            <dd className="text-[23px] font-semibold tracking-[-0.02em] whitespace-nowrap">{figure}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Categories({ data, year }: { data: Overview; year: string }) {
  const { t, lang, real, compact, money, percent } = useSettings();
  const rows = data.categories
    .map((c) => ({ name: c[lang], key: c.key, value: c.years[year]?.[real ? 1 : 0] ?? 0 }))
    .sort((a, b) => Number(a.key === "other") - Number(b.key === "other") || b.value - a.value);
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const largest = Math.max(...rows.map((r) => r.value));
  return (
    <Panel
      title={t(`${rows[0].name} leva ${percent(Math.round((100 * rows[0].value) / total))} do dinheiro`, `${rows[0].name} takes ${percent(Math.round((100 * rows[0].value) / total))} of the money`)}
      note={t(`Gasto por categoria em ${year}, na Câmara inteira.`, `Spending by category in ${year}, for the whole Chamber.`)}
      table={{
        head: [t("Categoria", "Category"), t("Gasto", "Spending"), t("Parte do total", "Share")],
        rows: rows.map((r) => [r.name, money(r.value), percent((100 * r.value) / total)]),
      }}
    >
      <ul className="flex flex-1 flex-col justify-between gap-2">
        {rows.map((r) => (
          <li key={r.key} title={`${r.name}: ${money(r.value)} (${percent((100 * r.value) / total)})`} className="group">
            <span className="text-[13px]">{r.name}</span>
            <span className="mt-1 flex items-center gap-2.5">
              <span className="h-3 min-w-[2px] rounded-r-[4px] bg-accent transition-[width] duration-300 group-hover:brightness-110" style={{ width: `${(82 * r.value) / largest}%` }} />
              <span className="text-[13px] whitespace-nowrap text-muted">{compact(r.value)}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Search({ deputies, onOpen }: { deputies: Deputy[]; onOpen: (id: number) => void }) {
  const { t } = useSettings();
  const [query, setQuery] = useState("");
  const term = plain(query.trim());
  const found = term.length > 1 ? deputies.filter((d) => plain(d.n).includes(term)).slice(0, 6) : [];
  const choose = (id: number) => { setQuery(""); onOpen(id); };
  return (
    <div className="relative w-full sm:w-64">
      <input
        type="search" value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) choose(found[0].id); if (e.key === "Escape") setQuery(""); }}
        placeholder={t("Buscar deputado", "Find a deputy")} aria-label={t("Buscar deputado", "Find a deputy")}
        className="h-9 w-full rounded-md border border-line bg-white px-3 text-[13px] placeholder:text-muted"
      />
      {term.length > 1 && (
        <ul className="absolute inset-x-0 top-10 z-20 overflow-hidden rounded-md border border-line bg-white shadow-[0_8px_24px_rgb(20_33_27/0.14)]">
          {found.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => choose(d.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-page focus-visible:bg-page">
                <Photo deputy={d} size={28} /><span className="min-w-0 flex-1 truncate">{d.n}</span><span className="text-muted">{d.p}-{d.uf}</span>
              </button>
            </li>
          ))}
          {!found.length && <li className="px-3 py-2.5 text-[13px] text-muted">{t("Ninguém com esse nome neste ano.", "No one with that name this year.")}</li>}
        </ul>
      )}
    </div>
  );
}

function Method({ data }: { data: Overview }) {
  const { t, percent, month } = useSettings();
  const [year, last] = data.lastComplete;
  const items: [string, string][] = [
    [t("Gasto alto não é irregularidade", "High spending is not wrongdoing"), t("A página mostra como cada deputado se compara aos colegas. Ela não aponta fraude, e há bons motivos para gastar mais, como a distância até Brasília.", "This page shows how each deputy compares with their peers. It does not point to fraud, and there are good reasons to spend more, such as the distance to Brasília.")],
    [t("Os meses recentes estão incompletos", "Recent months are incomplete"), t(`As notas podem chegar até três meses depois. Por isso os gráficos históricos param em ${month(last, "long")} de ${year}.`, `Invoices can arrive up to three months late, so the historical charts stop in ${month(last, "long")} ${year}.`)],
    [t("Como as médias são feitas", "How averages work"), t("Contam só os meses completos em que houve gasto. Deputados com menos de três desses meses ficam fora do mapa e dos pontos.", "They count only complete months with spending. Deputies with fewer than three such months are left out of the map and the dots.")],
    [t("Nem toda despesa tem nota publicada", "Not every expense has a published invoice"), t(`Em ${year}, ${percent(Math.round(100 * data.linked[year]))} dos lançamentos trazem o link da nota.`, `In ${year}, ${percent(Math.round(100 * data.linked[year]))} of entries link to the invoice.`)],
  ];
  return (
    <section className="mt-16">
      <h2 className="text-[26px] font-semibold tracking-[-0.02em]">{t("Como ler estes números", "How to read these numbers")}</h2>
      <dl className="mt-6 grid gap-x-12 gap-y-7 sm:grid-cols-2">
        {items.map(([title, text]) => (
          <div key={title}>
            <dt className="text-[15px] font-semibold">{title}</dt>
            <dd className="mt-1 max-w-[60ch] text-[14px] leading-relaxed text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
