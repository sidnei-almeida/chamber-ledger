"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Overview } from "@/lib/data";
import { useSettings } from "@/lib/settings";
import { Key, useScale } from "./ui";

/** `v`: prices of the time, `r`: today's prices. `f` only for months still being forecast. */
type Bar = { y: number; m: number; v: number; r: number; expected?: number; f?: { lo: number; hi: number; received: number } };
type Scene = {
  title: string; text: React.ReactNode; keys?: React.ReactNode;
  /** First and last bar in view, the value at the top of the scale and how far bars are in today's prices. */
  from: number; to: number; top: number; real: number;
  lit: (bar: Bar) => boolean;
};

const FIRST_YEAR = 2009;
const at = (year: number, month: number) => (year - FIRST_YEAR) * 12 + month - 1;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * (3 - 2 * t);
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Room for the scale, left of the bars. */
const GUTTER = { wide: 82, narrow: 66 };

const COLOR = { night: "#0c0e10", ink: "#f3efe6", muted: "#9da1a1", line: "#24292d", dim: "#3a3022", high: "#ffd68a", accent: "#cf8a26", low: "#4a3210", second: "#a7b4b9" };

export function Story({ data }: { data: Overview }) {
  const { t, lang, index, indexName, compact, money, number, percent, month } = useSettings();
  const scale = useScale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const goal = useRef(0);
  const [hover, setHover] = useState<{ i: number; x: number; y: number; flip: boolean } | null>(null);
  const hovered = useRef<number | null>(null);
  const redraw = useRef<() => void>(() => {});
  const [year, last] = data.lastComplete;

  const bars = useMemo<Bar[]>(() => {
    const past: Bar[] = data.monthly.filter((p) => p.y < year || (p.y === year && p.m <= last)).map((p) => ({ y: p.y, m: p.m, v: p.v, r: p.r }));
    for (const p of data.pandemic.months) if (p.expected !== null) past[at(data.pandemic.year, p.m)].expected = p.expected;
    return [...past, ...data.forecast.map((f) => ({ y: f.y, m: f.m, v: f.v, r: f.v, f }))];
  }, [data, year, last]);

  const scenes = useMemo<Scene[]>(() => {
    const long = {
      format: (value: number) => {
        const [size, pt, en] = value >= 1e9 ? [1e9, "bilhões", "billion"] : [1e6, "milhões", "million"];
        return `R$${lang === "pt" ? "\u00a0" : ""}${number(value / size)}\u00a0${t(pt, en)}`;
      },
    };
    const done = bars.filter((b) => !b.f);
    const full = { from: -0.5, to: bars.length - 0.5 };
    const top = Math.max(...bars.map((b) => b.f?.hi ?? b.v)) * 1.04;
    const topReal = Math.max(...done.map((b) => b.r)) * 1.04;
    const before = 2010, after = year - 1;
    const average = (y: number, key: "v" | "r") => mean(done.filter((b) => b.y === y).map((b) => b[key]));
    const change = (key: "v" | "r") => 100 * (average(after, key) / average(before, key) - 1);
    const compared = (b: Bar) => b.y === before || b.y === after;
    const complete = Array.from({ length: after - before + 1 }, (_, i) => before + i);
    const rushes = complete.filter((y) => {
      const months = done.filter((b) => b.y === y).map((b) => b.v);
      return months[11] > mean(months.slice(0, 11));
    }).length;
    const ban = data.ceiling.elections.filter((e) => e.y < year).at(-1)!;
    const next = data.forecast.find((f) => f.m === 12) ?? data.forecast[data.forecast.length - 1];
    const named = month(next.m, "long");
    const real = change("r");

    return [
      {
        ...full, top, real: 0, lit: () => true,
        title: long.format(data.monthly.reduce((sum, p) => sum + p.v, 0)),
        text: t("É quanto os deputados federais gastaram da cota parlamentar desde 2009. Cada barra é um mês.", "That is what Brazil's federal deputies have spent from their expense allowance since 2009. Each bar is a month."),
      },
      {
        ...full, top: topReal, real: 0, lit: compared,
        title: t("Parece que o gasto só cresceu.", "Spending seems to have only grown."),
        text: t(`Em ${before}, a Câmara gastava ${long.format(average(before, "v"))} por mês. Em ${after}, foram ${long.format(average(after, "v"))}: ${percent(Math.round(change("v")), true)}.`, `In ${before}, the Chamber spent ${long.format(average(before, "v"))} a month. In ${after}, it was ${long.format(average(after, "v"))}: ${percent(Math.round(change("v")), true)}.`),
      },
      {
        ...full, top: topReal, real: 1, lit: compared,
        title: index === "m2"
          ? (real < 0 ? t("Mas o dinheiro no país cresceu mais.", "But the country's money grew more.") : t("Parte disso é dinheiro novo.", "Part of that is new money."))
          : (real < 0 ? t("Mas a inflação cresceu mais.", "But inflation grew more.") : t("Parte disso é inflação.", "Part of that is inflation.")),
        text: t(`Em dinheiro de hoje, pelo ${indexName}, ${before} custou ${long.format(average(before, "r"))} por mês, e ${after}, ${long.format(average(after, "r"))}. A variação corrigida é de ${percent(Math.round(real), true)}.`, `In today's money, by ${indexName}, ${before} cost ${long.format(average(before, "r"))} a month and ${after} cost ${long.format(average(after, "r"))}. The adjusted change is ${percent(Math.round(real), true)}.`),
      },
      {
        from: at(2019, 7) - 0.5, to: at(2021, 6) + 0.5, top, real: 0, lit: (b) => b.expected !== undefined,
        title: t(`A pandemia tirou ${long.format(-data.pandemic.gap)} da conta.`, `The pandemic took ${long.format(-data.pandemic.gap)} off the bill.`),
        text: t(`De março a dezembro de 2020, o gasto ficou ${percent(-data.pandemic.gapPercent)} abaixo do que o modelo esperava em fevereiro.`, `From March to December 2020, spending was ${percent(-data.pandemic.gapPercent)} below what the model expected in February.`),
        keys: <><Key color={COLOR.accent} shape="box">{t("Gasto real", "Actual spending")}</Key><Key color={COLOR.second}>{t("Esperado sem a pandemia", "Expected without the pandemic")}</Key></>,
      },
      {
        from: at(ban.y, 1) - 6.5, to: at(ban.y, 12) + 0.5, top, real: 0, lit: (b) => b.y === ban.y && b.m >= 7 && b.m <= 9,
        title: t("Antes do voto, as luzes se apagam.", "Before the vote, the lights go out."),
        text: t(`Candidatos não podem usar a cota com divulgação nos 120 dias antes da eleição. De julho a setembro de ${ban.y}, essa despesa caiu ${percent(Math.round(-ban.publicity))} e as outras, ${percent(Math.round(-ban.rest))}.`, `Candidates cannot spend the allowance on publicity in the 120 days before an election. From July to September ${ban.y}, that spending fell ${percent(Math.round(-ban.publicity))} and the rest fell ${percent(Math.round(-ban.rest))}.`),
      },
      {
        from: at(after - 2, 1) - 0.5, to: at(after, 12) + 0.5, top, real: 0, lit: (b) => b.m === 12,
        title: t("O que sobra se perde em dezembro.", "What is left is lost in December."),
        text: t(`O saldo da cota acumula durante o ano e zera no dia 31. Em ${rushes} dos ${complete.length} anos entre ${before} e ${after}, dezembro ficou acima da média dos outros meses.`, `The unspent allowance adds up during the year and is wiped on the 31st. In ${rushes} of the ${complete.length} years from ${before} to ${after}, December was above the average of the other months.`),
      },
      {
        from: at(year, 1) - 0.5, to: at(year, 12) + 0.5, top, real: 0, lit: (b) => Boolean(b.f),
        title: t(`${next.m === 12 ? "Este dezembro" : named[0].toUpperCase() + named.slice(1)} deve chegar a ${long.format(next.v)}.`, `This ${named} should reach ${long.format(next.v)}.`),
        text: t(`A faixa provável vai de ${compact(next.lo)} a ${compact(next.hi)}. Até agora chegaram notas de ${compact(next.received)}, e elas podem demorar três meses.`, `The likely range is ${compact(next.lo)} to ${compact(next.hi)}. Invoices so far add up to ${compact(next.received)}, and they can take three months to arrive.`),
        keys: <><Key color={COLOR.accent} shape="box">{t("Notas já recebidas", "Invoices received")}</Key><Key color={COLOR.second}>{t("Previsão, com a faixa de 80%", "Forecast, with its 80% range")}</Key></>,
      },
    ];
  }, [bars, data, year, lang, index, indexName, t, compact, number, percent, month]);

  const action = playing ? t("Pausar", "Pause") : scene === scenes.length - 1 ? t("Rever", "Replay") : t("Assistir", "Play");
  const go = (next: number) => setScene(Math.min(scenes.length - 1, Math.max(0, next)));
  useEffect(() => { goal.current = scene; redraw.current(); }, [scene]);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => (scene < scenes.length - 1 ? setScene(scene + 1) : setPlaying(false)), 6500);
    return () => clearTimeout(timer);
  }, [playing, scene, scenes.length]);

  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext("2d")!;
        const still = matchMedia("(prefers-reduced-motion: reduce)");
    const font = getComputedStyle(element).fontFamily;
    let camera = -1, frame = 0, width = 0, height = 0, start = 0;

    const draw = (rise: number) => {
      const a = Math.min(scenes.length - 1, Math.floor(camera)), b = Math.min(scenes.length - 1, a + 1), k = camera - a;
      const A = scenes[a], B = scenes[b];
      const weight = (i: number) => clamp(1 - Math.abs(camera - i) * 1.6);
      const from = mix(A.from, B.from, k), to = mix(A.to, B.to, k), top = mix(A.top, B.top, k), real = mix(A.real, B.real, k);
      const narrow = width < 640;
      const left = narrow ? GUTTER.narrow : GUTTER.wide * scale, right = narrow ? 14 : 24;
      const base = Math.min(height * 0.84, height - 116 * scale), tall = height * (narrow ? 0.42 : 0.53);
      const step = (width - left - right) / (to - from);
      const x = (i: number) => left + (i - from) * step;
      const h = (value: number) => (tall * value) / top;
      const thick = Math.max(1, step * (step > 14 ? 0.7 : 0.74));

      context.clearRect(0, 0, width, height);
      context.font = `${12 * scale}px ${font}`;
      context.textBaseline = "alphabetic";

      // The scale: few lines, behind everything.
      const unit = top > 45e6 ? 20e6 : 10e6;
      context.textAlign = "right";
      for (let value = unit; value < top * 0.98; value += unit) {
        context.globalAlpha = 0.6 * rise;
        context.fillStyle = COLOR.line;
        context.fillRect(left, base - h(value), width - left - right, 1);
        context.globalAlpha = 0.85 * rise;
        context.fillStyle = COLOR.muted;
        context.fillText(compact(value), left - 10, base - h(value) + 4);
      }

      const glow = context.createLinearGradient(0, base - tall, 0, base);
      glow.addColorStop(0, COLOR.high); glow.addColorStop(0.45, COLOR.accent); glow.addColorStop(1, COLOR.low);
      const first = Math.max(0, Math.floor(from) - 1), end = Math.min(bars.length - 1, Math.ceil(to) + 1);
      const heights: number[] = [];
      context.save();
      context.beginPath();
      context.rect(left - 1, 0, width - left - right + 2, height);
      context.clip();
      for (let i = first; i <= end; i++) {
        const { f } = bars[i];
        if (!f) continue;
        context.globalAlpha = 0.26 * weight(scenes.length - 1);
        context.fillStyle = COLOR.second;
        context.fillRect(x(i) - thick / 2, base - h(f.hi), thick, h(f.hi) - h(f.lo));
      }
      const paint = () => {
        for (let i = first; i <= end; i++) {
          const bar = bars[i];
          const appear = still.matches ? 1 : ease(clamp(rise * 2.2 - (1.2 * i) / bars.length));
          const size = h(bar.f ? bar.f.received : mix(bar.v, bar.r, real)) * appear;
          heights[i] = size;
          const light = mix(Number(A.lit(bar)), Number(B.lit(bar)), k);
          const shown = bar.f ? weight(scenes.length - 1) : 1;
          const px = x(i) - thick / 2;
          context.globalAlpha = shown;
          context.fillStyle = COLOR.dim;
          context.fillRect(px, base - size, thick, size);
          context.globalAlpha = shown * light;
          context.fillStyle = hovered.current === i ? COLOR.high : glow;
          context.fillRect(px, base - size, thick, size);
          if (hovered.current === i) { context.globalAlpha = 1; context.fillRect(px, base - size, thick, size); }
        }
      };
      paint();

      // The mirror pool: the same bars upside down, fading out.
      context.save();
      context.translate(0, base * 2 + 4);
      context.scale(1, -1);
      paint();
      context.restore();
      const water = context.createLinearGradient(0, base + 3, 0, height);
      water.addColorStop(0, "rgb(12 14 16 / 0.74)"); water.addColorStop(1, "rgb(12 14 16 / 1)");
      context.globalAlpha = 1;
      context.fillStyle = water;
      context.fillRect(0, base + 1, width, height - base);

      // What the model expected in 2020, and what it expects now.
      context.fillStyle = COLOR.second;
      for (let i = first; i <= end; i++) {
        const bar = bars[i];
        if (bar.expected !== undefined) {
          context.globalAlpha = weight(3);
          context.fillRect(x(i) - thick * 0.6, base - h(bar.expected) - 1.5, thick * 1.2, 3);
        }
        if (bar.f) {
          context.globalAlpha = weight(scenes.length - 1);
          context.fillRect(x(i) - thick * 0.6, base - h(bar.v) - 1.5, thick * 1.2, 3);
        }
      }

      context.restore();

      // Names under the bars: months when they fit, years when they do not.
      context.textAlign = "center";
      context.fillStyle = COLOR.muted;
      const years = narrow ? 4 : 2;
      const months = clamp((step - 12) / 3);
      for (let i = first; i <= end; i++) {
        const { y, m } = bars[i];
        const px = x(i);
        if (px < left - 2 || px > width - right + 2) continue;
        if (months > 0) {
          context.globalAlpha = months;
          if (step > 30 || m % 2 === 1 || step > 24) context.fillText(narrow || step < 30 ? month(m)[0].toUpperCase() : month(m), px, base + 22 * scale);
          if (m === 1 || (i === Math.ceil(from + 0.01) && m < 10)) context.fillText(String(y), px, base + 42 * scale);
        }
        if (months < 1 && m === 1 && ((y - FIRST_YEAR) % years === 0 || step > 8) && px < width - right - 14) {
          context.globalAlpha = (1 - months) * rise;
          context.fillText(String(y), Math.max(px, left + 14), base + 22 * scale);
        }
      }

      // The numbers that a scene is about, written on the bars themselves.
      const label = (i: number, text: string, lift: number, alpha: number) => {
        if (alpha <= 0) return;
        context.globalAlpha = alpha;
        context.font = `600 ${(narrow ? 12 : 14) * scale}px ${font}`;
        context.lineWidth = 5; context.strokeStyle = COLOR.night; context.lineJoin = "round";
        const px = Math.min(width - right - context.measureText(text).width / 2, Math.max(left + context.measureText(text).width / 2, x(i)));
        context.strokeText(text, px, base - lift - 12);
        context.fillStyle = COLOR.ink;
        context.fillText(text, px, base - lift - 12);
      };
      for (const y of [2010, year - 1]) {
        const months = bars.filter((bar) => bar.y === y && !bar.f);
        const peak = Math.max(...months.map((bar) => heights[at(bar.y, bar.m)] ?? 0));
        label(at(y, 6) + 0.5, `${compact(mean(months.map((bar) => bar.v)))}`, peak, weight(1));
        label(at(y, 6) + 0.5, `${compact(mean(months.map((bar) => bar.r)))}`, peak, weight(2));
      }
      for (const y of [year - 3, year - 2, year - 1]) label(at(y, 12), compact(bars[at(y, 12)].v), h(bars[at(y, 12)].v), weight(5));
      const final = bars[bars.length - 1];
      label(bars.length - 1, compact(final.v), h(final.f?.hi ?? final.v), weight(6));
      context.globalAlpha = 1;
    };

    const tick = (now: number) => {
      frame = 0;
      start ||= now;
      const end = goal.current;
      if (camera < 0 || still.matches) camera = end;
      // A steady push that slows down on arrival, like a dolly.
      const move = Math.min(Math.abs(end - camera), 0.004 + Math.abs(end - camera) * 0.055);
      camera += Math.sign(end - camera) * Math.min(0.03, move);
      if (Math.abs(end - camera) < 0.0005) camera = end;
      const rise = still.matches ? 1 : clamp((now - start) / 1500);
      draw(rise);
      if (camera !== end || rise < 1) request();
    };
    const request = () => { frame ||= requestAnimationFrame(tick); };
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(2, devicePixelRatio);
      width = element.clientWidth; height = element.clientHeight;
      element.width = width * ratio; element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      request();
    });
    resize.observe(element);
    redraw.current = request;
    document.fonts.ready.then(request);

    const find = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      const { from, to } = scenes[Math.round(camera)];
      const side = width < 640 ? GUTTER.narrow : GUTTER.wide * scale, end = width < 640 ? 14 : 24;
      const px = event.clientX - box.left, py = event.clientY - box.top;
      const i = Math.round(from + ((px - side) / (width - side - end)) * (to - from));
      const inside = py > height * 0.4 && py < height * 0.9 && i >= 0 && i < bars.length && i > from && i < to && (!bars[i].f || Math.round(camera) === scenes.length - 1);
      const next = inside ? i : null;
      if (next !== hovered.current) request();
      hovered.current = next;
      setHover(next === null ? null : { i: next, x: px, y: py, flip: px > width / 2 });
    };
    const leave = () => { hovered.current = null; setHover(null); request(); };
    element.addEventListener("pointermove", find);
    element.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      element.removeEventListener("pointermove", find);
      element.removeEventListener("pointerleave", leave);
    };
  }, [bars, scenes, compact, month, year, scale]);

  const bar = hover && bars[hover.i];
  const inReal = scene === 2;
  return (
    <section
      aria-label={t("A história do gasto", "The story of the spending")}
      className="@container relative min-h-[520px] overflow-hidden border border-line bg-surface lg:min-h-0"
      onKeyDown={(e) => { if (e.key === "ArrowRight") { setPlaying(false); go(scene + 1); } if (e.key === "ArrowLeft") { setPlaying(false); go(scene - 1); } }}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full touch-pan-y" role="img" aria-label={t("Gasto mensal da Câmara desde 2009, em barras. A tabela completa está em O ciclo.", "Monthly spending by the Chamber since 2009, as bars. The full table is in The cycle.")} />
      {scenes.map((s, i) => (
        <div
          key={i} aria-hidden={i !== scene}
          className="pointer-events-none absolute inset-x-4 top-4 transition-[opacity,translate] duration-700 ease-out sm:inset-x-6 sm:top-5"
          style={{ opacity: i === scene ? 1 : 0, translate: `${i === scene ? 0 : i < scene ? -32 : 32}px 0`, transitionDelay: i === scene ? "250ms" : "0ms" }}
        >
          <h2 className={`font-display leading-[0.92] font-medium text-balance ${i ? "text-[clamp(34px,min(5.6cqw,8.5vh),100px)]" : "text-[clamp(52px,min(10cqw,14vh),190px)]"}`}>{s.title}</h2>
          <p className="mt-2.5 max-w-[62ch] text-[clamp(13.5px,1.35cqw,23px)] leading-normal text-ink/80">{s.text}</p>
          {s.keys && <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1">{s.keys}</div>}
        </div>
      ))}
      {bar && (
        <div className="pointer-events-none absolute z-10 w-max rounded-md border border-line bg-raised px-3 py-2 text-[length:calc(13*var(--u))] leading-snug" style={{ left: hover.x, top: hover.y, transform: `translate(${hover.flip ? "calc(-100% - 12px)" : "12px"}, -100%)` }}>
          <span className="block text-muted">{month(bar.m, "long")} {bar.y}</span>
          <strong className="block text-[length:calc(15*var(--u))] font-semibold">{money(inReal ? bar.r : bar.v)}</strong>
          {bar.f && <span className="text-muted">{t("previsto", "forecast")}<br />{compact(bar.f.received)} {t("já recebidos", "received so far")}</span>}
          {inReal && <span className="text-muted">{t("em dinheiro de hoje", "in today's money")}</span>}
          {scene === 3 && bar.expected && <span className="text-muted">{t("esperado", "expected")}: {money(bar.expected)}</span>}
        </div>
      )}
      {/* Only the play mark. The bars beside it and the arrow keys move between scenes. */}
      <div className="absolute inset-x-4 bottom-3 flex items-center gap-3 sm:inset-x-6">
        <button
          type="button" aria-label={action} data-hint={action}
          onClick={() => { if (!playing) go(scene === scenes.length - 1 ? 0 : scene + 1); setPlaying(!playing); }}
          className="-ml-2 grid size-9 shrink-0 place-items-center rounded-md text-light transition-colors hover:text-ink"
        >
          <svg width={18 * scale} height={18 * scale} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
            <path d={playing ? "M4 2.500h2.600v11H4ZM9.400 2.500H12v11H9.400Z" : "M4 2.200v11.600L13.500 8Z"} />
          </svg>
        </button>
        <div className="flex flex-1 gap-1.5" role="group" aria-label={t("Cenas", "Scenes")}>
          {scenes.map((s, i) => (
            <button key={i} type="button" data-hint={s.title} aria-label={s.title} aria-current={i === scene} onClick={() => { setPlaying(false); go(i); }} className="group flex h-9 flex-1 items-center">
              <span className={`h-[3px] w-full overflow-hidden transition-colors ${i < scene ? "bg-accent" : "bg-faint group-hover:bg-muted"}`}>
                {i === scene && <span key={String(playing)} className={`block h-full bg-light ${playing ? "scene-progress" : ""}`} />}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
