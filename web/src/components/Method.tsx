"use client";

import { median, MIN_MONTHS, newestOf, STATES, type Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Count, turn, useEntrance } from "./motion";
import { useScale, useSize } from "./ui";

/** Latitude and longitude of each state capital. */
const CAPITALS: Record<string, [number, number]> = {
  AC: [-9.97, -67.81], AL: [-9.67, -35.74], AM: [-3.12, -60.02], AP: [0.03, -51.07], BA: [-12.97, -38.5], CE: [-3.73, -38.53],
  DF: [-15.79, -47.88], ES: [-20.32, -40.34], GO: [-16.69, -49.26], MA: [-2.53, -44.3], MG: [-19.92, -43.94], MS: [-20.47, -54.62],
  MT: [-15.6, -56.1], PA: [-1.46, -48.5], PB: [-7.12, -34.86], PE: [-8.05, -34.88], PI: [-5.09, -42.8], PR: [-25.43, -49.27],
  RJ: [-22.91, -43.17], RN: [-5.79, -35.21], RO: [-8.76, -63.9], RR: [2.82, -60.67], RS: [-30.03, -51.23], SC: [-27.6, -48.55],
  SE: [-10.91, -37.07], SP: [-23.55, -46.63], TO: [-10.18, -48.33],
};
const rad = (degrees: number) => (degrees * Math.PI) / 180;
/** Straight line from a state's capital to Brasília, in km. */
function distance(uf: string) {
  const [a, b] = CAPITALS[uf], [c, d] = CAPITALS.DF;
  const cosine = Math.sin(rad(a)) * Math.sin(rad(c)) + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(b - d));
  return 6371 * Math.acos(Math.min(1, cosine));
}

/** Each rule is shown working on the data, not only stated. */
export function Method({ data }: { data: Overview }) {
  const { t, percent, month, number } = useSettings();
  const [year, last] = data.lastComplete;
  const full = last === 12 ? year : year - 1;
  const few = data.deputies[full].filter((d) => d.m < MIN_MONTHS).length;
  const share = Math.round(100 * data.linked[newestOf(data)]);
  return (
    <section className="flex flex-1 flex-col lg:min-h-[640px]">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-12 gap-y-4 pt-1 pb-[calc(22*var(--u))]">
        <h2 className="font-display text-[clamp(44px,5vw,120px)] leading-[0.94] font-medium text-balance">{t("Como ler estes números", "How to read these numbers")}</h2>
        <p className="text-[length:calc(14*var(--u))] leading-relaxed text-muted lg:text-right">
          <span className="font-display text-[length:calc(30*var(--u))] leading-none font-medium text-ink"><Count value={data.rows} format={(v) => number(Math.round(v))} /></span><br />
          {t(`despesas publicadas pela Câmara desde ${data.monthly[0].y}`, `expenses published by the Chamber since ${data.monthly[0].y}`)}
        </p>
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2 lg:grid-rows-2">
        <Rule title={t("Gasto alto não é irregularidade", "High spending is not wrongdoing")}
          text={t("Há bons motivos para gastar mais. Um deles é a distância: a cota é maior para quem vem de longe, por causa das passagens.", "There are good reasons to spend more. One is distance: the allowance is larger for those who come from far away, because of flights.")}
          caption={t(`Gasto mensal mediano de cada estado em ${full}, pela distância da capital até Brasília`, `Median monthly spending of each state in ${full}, by distance from the capital to Brasília`)}>
          <Distance data={data} year={full} />
        </Rule>
        <Rule title={t("Os meses recentes estão incompletos", "Recent months are incomplete")}
          text={t(`As notas podem chegar até três meses depois. Por isso os gráficos históricos param em ${month(last, "long")} de ${year}.`, `Invoices can arrive up to three months late, so the historical charts stop in ${month(last, "long")} ${year}.`)}
          caption={t("Tracejado: quanto a previsão espera para o mês", "Dashed: what the forecast expects for the month")}>
          <Arriving data={data} />
        </Rule>
        <Rule title={t("A média conta só os meses com gasto", "Averages count only months with spending")}
          text={t(`Com menos de ${MIN_MONTHS} meses, a média diz pouco. Em ${full}, ${few} deputados ficaram fora do mapa e dos pontos por isso.`, `With fewer than ${MIN_MONTHS} months, an average says little. In ${full}, that left ${few} deputies out of the map and the dots.`)}
          caption={t(`Três exemplos de ${full}, pelos meses com gasto`, `Three examples from ${full}, by months with spending`)}>
          <Averages data={data} year={full} />
        </Rule>
        <Rule title={t("Nem toda despesa tem nota publicada", "Not every expense has a published invoice")}
          text={t(`Em ${newestOf(data)}, ${percent(share)} dos lançamentos trazem o link da nota. Os outros mostram só valor, data e fornecedor.`, `In ${newestOf(data)}, ${percent(share)} of entries link to the invoice. The others show only the amount, date and supplier.`)}>
          <Invoices share={share} />
        </Rule>
      </div>
    </section>
  );
}

function Rule({ title, text, caption, children }: { title: string; text: string; caption?: string; children: React.ReactNode }) {
  return (
    <article className="panel grid min-h-0 gap-x-[calc(28*var(--u))] gap-y-5 border border-line bg-surface p-[calc(20*var(--u))] sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div>
        <h3 className="font-display text-[length:calc(29*var(--u))] leading-[1.04] font-medium text-balance">{title}</h3>
        <p className="mt-3 text-[length:calc(14*var(--u))] leading-relaxed text-muted">{text}</p>
      </div>
      <figure className="flex min-h-[210px] min-w-0 flex-col">
        <div className="relative min-h-0 flex-1">{children}</div>
        {caption && <figcaption className="mt-2 text-[length:calc(12*var(--u))] leading-snug text-muted">{caption}</figcaption>}
      </figure>
    </article>
  );
}

/** States leave Brasília and stop at their distance. */
function Distance({ data, year }: { data: Overview; year: number }) {
  const { t, real, compact, money, number } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([460, 230]);
  const scale = useScale(), p = useEntrance(1900);
  const size = 12 * scale, left = 70 * scale, bottom = height - 24 * scale, top = 8 * scale, right = width - 26 * scale;
  const points = Object.keys(CAPITALS).flatMap((uf) => {
    const values = data.deputies[year].filter((d) => d.uf === uf && d.m >= MIN_MONTHS).map((d) => (real ? d.ar : d.a));
    return values.length ? [{ uf, km: distance(uf), value: median(values) }] : [];
  }).sort((a, b) => a.km - b.km);
  const values = points.map((d) => d.value);
  const low = Math.floor(Math.min(...values) / 10_000) * 10_000, high = Math.ceil(Math.max(...values) / 10_000) * 10_000;
  const x = (km: number) => left + (km / 2600) * (right - left), y = (v: number) => bottom - ((v - low) / (high - low)) * (bottom - top);
  const ticks = Array.from({ length: (high - low) / 10_000 + 1 }, (_, i) => low + i * 10_000);
  const named = new Set([points[0].uf, points.at(-1)!.uf]);
  return (
    <div ref={ref} className="absolute inset-0">
      <svg width={width} height={height} role="img" className="absolute inset-0" aria-label={t("Distância até Brasília e gasto mensal mediano de cada estado", "Distance to Brasília and median monthly spending of each state")}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={left - 10} y={y(v)} dy="0.35em" textAnchor="end" fontSize={size} fill="var(--color-muted)">{compact(v)}</text>
          </g>
        ))}
        {[0, 1000, 2000].map((km) => <text key={km} x={x(km)} y={bottom + 18 * scale} textAnchor={km ? "middle" : "start"} fontSize={size} fill="var(--color-muted)">{number(km)} km</text>)}
        {points.map((d, i) => {
          const q = turn(p, i, points.length, 0.55), cx = x(d.km * q), cy = y(points[0].value + (d.value - points[0].value) * q);
          return (
            <g key={d.uf} data-hint={`${STATES[d.uf]}, ${number(Math.round(d.km))} km|${money(d.value)}`} opacity={Math.min(1, q * 4)}>
              <circle cx={cx} cy={cy} r={12 * scale} fill="transparent" />
              <circle cx={cx} cy={cy} r={4.5 * scale} fill="var(--color-light)" stroke="var(--color-surface)" strokeWidth={1.5} />
              {named.has(d.uf) && <text x={cx + 9 * scale} y={cy} dy="0.35em" fontSize={size} fill="var(--color-ink)" opacity={q}>{d.uf}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Complete months stand; in the last ones the invoices are still filling the outline. */
function Arriving({ data }: { data: Overview }) {
  const { t, month, compact, money } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([460, 230]);
  const scale = useScale(), p = useEntrance(1700);
  const [year, last] = data.lastComplete;
  const months = data.monthly.slice(-12).map((d) => ({
    ...d, open: d.y > year || (d.y === year && d.m > last), expected: data.forecast.find((f) => f.y === d.y && f.m === d.m)?.v ?? 0,
  }));
  const size = 12 * scale, top = 34 * scale, bottom = height - 24 * scale, step = width / months.length, bar = step * 0.62;
  const largest = Math.max(...months.map((d) => Math.max(d.v, d.expected)));
  const tall = (v: number) => (v / largest) * (bottom - top);
  const border = months.findIndex((d) => d.open) * step;
  return (
    <div ref={ref} className="absolute inset-0">
      <svg width={width} height={height} role="img" className="absolute inset-0" aria-label={t("Gasto dos últimos 12 meses: completos e ainda recebendo notas", "Spending of the last 12 months: complete, and still receiving invoices")}>
        <defs><linearGradient id="arriving" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f2b651" /><stop offset="1" stopColor="#8a5a1a" /></linearGradient></defs>
        <line x1={border} x2={border} y1={0} y2={bottom} stroke="var(--color-faint)" />
        <text x={border - 9} y={size} textAnchor="end" fontSize={size} fill="var(--color-muted)">{t("Completos", "Complete")}</text>
        <text x={border + 9} y={size} fontSize={size} fill="var(--color-ink)">{t("Chegando", "Arriving")}</text>
        <line x1={0} x2={width} y1={bottom} y2={bottom} stroke="var(--color-line)" />
        {months.map((d, i) => {
          const q = turn(p, i, months.length, 0.5), x = i * step + (step - bar) / 2, h = tall(d.v) * q;
          return (
            <g key={i} data-hint={`${month(d.m, "long")} ${d.y}${d.open ? t(", até agora", ", so far") : ""}|${money(d.v)}${d.expected > d.v ? t(` de ${compact(d.expected)} previstos`, ` of ${compact(d.expected)} expected`) : ""}`}>
              <rect x={i * step} y={top} width={step} height={bottom - top} fill="transparent" />
              {d.expected > d.v && <rect x={x + 0.5} y={bottom - tall(d.expected)} width={bar - 1} height={tall(d.expected)} fill="none" stroke="var(--color-muted)" strokeDasharray="3 3" opacity={q} />}
              <rect x={x} y={bottom - h} width={bar} height={h} fill="url(#arriving)" opacity={d.open ? 1 : 0.55} />
              <text x={x + bar / 2} y={height - 6 * scale} textAnchor="middle" fontSize={size} fill={d.open ? "var(--color-ink)" : "var(--color-muted)"}>{step < 34 * scale ? month(d.m)[0].toUpperCase() : month(d.m)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Three cases, each with the number of deputies in it. */
function Averages({ data, year }: { data: Overview; year: number }) {
  const { t } = useSettings();
  const p = useEntrance(1700);
  const cases = [12, 7, 2].map((months) => ({ months, count: data.deputies[year].filter((d) => d.m === months).length }));
  return (
    <ul className="flex h-full flex-col justify-around gap-2">
      {cases.map(({ months, count }, row) => {
        const out = months < MIN_MONTHS;
        return (
          <li key={months}>
            <div className="mb-2 flex items-baseline justify-between gap-3 text-[length:calc(13*var(--u))] whitespace-nowrap">
              <span>{t(`${months} meses`, `${months} months`)} <span className="ml-1.5 text-muted">{t(`${count} deputados`, `${count} deputies`)}</span></span>
              <span className={out ? "text-muted" : ""}>{out ? t("fica fora", "left out") : t(`total ÷ ${months}`, `total ÷ ${months}`)}</span>
            </div>
            <div className="grid grid-cols-12 gap-[calc(4*var(--u))]" aria-hidden>
              {Array.from({ length: 12 }, (_, i) => {
                const on = i < months, q = turn(p, row * 6 + i, 24, 0.3);
                return (
                  <span key={i} className="relative h-[calc(24*var(--u))] overflow-hidden border border-line">
                    {on && <span className={`absolute inset-0 origin-bottom ${out ? "bg-faint" : "bg-light"}`} style={{ transform: `scaleY(${q})` }} />}
                  </span>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** A hundred expenses, each a slip of paper. The lit ones have a published invoice. */
function Invoices({ share }: { share: number }) {
  const { t, percent } = useSettings();
  const [ref, width, height] = useSize<HTMLDivElement>([460, 230]);
  const scale = useScale(), p = useEntrance(1800);
  const legend = 30 * scale, room = height - legend;
  // The number of columns that draws the largest slips.
  const cols = [10, 20, 25].reduce((best, c) => (Math.min(width / c, room / (100 / c) / 1.25) > Math.min(width / best, room / (100 / best) / 1.25) ? c : best), 10);
  const lines = 100 / cols, cw = width / cols, ch = room / lines;
  const w = Math.min(cw * 0.72, (ch * 0.8) / 1.25), h = w * 1.25, row = Math.min(ch, h * 1.5), start = (room - row * lines) / 2;
  return (
    <div ref={ref} className="absolute inset-0">
      <svg width={width} height={height} role="img" className="absolute inset-0" aria-label={t(`${share} de cada 100 despesas têm nota publicada`, `${share} in every 100 expenses have a published invoice`)}>
        {Array.from({ length: 100 }, (_, i) => {
          const on = i < share, q = turn(p, i, 100, 0.25);
          const x = (i % cols) * cw + (cw - w) / 2, y = start + Math.floor(i / cols) * row + (row - h) / 2, fold = w * 0.3;
          return (
            <g key={i} transform={`translate(${x} ${y + (1 - q) * 8})`} opacity={q}>
              <path d={`M0.5 0.5H${w - fold}L${w - 0.5} ${fold}V${h - 0.5}H0.5Z`} fill={on ? "var(--color-light)" : "none"} stroke={on ? "none" : "var(--color-faint)"} />
              {on && <path d={`M${w * 0.22} ${h * 0.5}H${w * 0.78}M${w * 0.22} ${h * 0.72}H${w * 0.6}`} stroke="var(--color-surface)" strokeWidth={Math.max(1, w * 0.07)} opacity="0.65" />}
            </g>
          );
        })}
      </svg>
      <p className="absolute inset-x-0 bottom-0 flex flex-wrap gap-x-5 text-[length:calc(12.5*var(--u))] text-muted">
        <span><span className="font-semibold text-ink">{percent(share)}</span> {t("com nota", "with an invoice")}</span>
        <span><span className="font-semibold text-ink">{percent(100 - share)}</span> {t("sem nota publicada", "without a published one")}</span>
      </p>
    </div>
  );
}
