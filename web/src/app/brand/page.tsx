import type { Metadata } from "next";
import type { Overview } from "@/lib/data";
import { pageOverview } from "@/lib/page-data";
import { Logo, Symbol } from "@/components/Logo";

export const metadata: Metadata = { title: "Kit de marca · Chamber Ledger" };

const COLORS = [
  { name: "Noite", token: "page", hex: "#050607", use: "O fundo de tudo. Quase preto, para a luz ter onde aparecer.", dark: true },
  { name: "Concreto", token: "surface", hex: "#0c0e10", use: "Painéis e gráficos.", dark: true },
  { name: "Concreto claro", token: "raised", hex: "#15181b", use: "Controles e dicas sobre o painel.", dark: true },
  { name: "Marfim", token: "ink", hex: "#f3efe6", use: "Títulos, números e texto." },
  { name: "Cinza", token: "muted", hex: "#9da1a1", use: "Texto de apoio, eixos e legendas." },
  { name: "Luz", token: "light", hex: "#f2b651", use: "Um destaque por tela: a ação principal ou o dado em foco." },
  { name: "Âmbar", token: "accent", hex: "#cf8a26", use: "A série principal dos gráficos." },
  { name: "Platina", token: "second", hex: "#a7b4b9", use: "A comparação: previsão, mediana, o que era esperado." },
];
const RAMP = ["#2b2112", "#6b4c18", "#956817", "#c08720", "#e6ab43", "#ffd68a"];

function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return ((x + 0.05) / (y + 0.05)).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/** Every complete month since 2009, as a city mirrored in water. */
function Skyline({ overview }: { overview: Overview }) {
  const [year, last] = overview.lastComplete;
  const months = overview.monthly.filter((p) => p.y < year || p.m <= last);
  const top = Math.max(...months.map((p) => p.v));
  const step = 1200 / months.length;
  const rects = months.map((p, i) => <rect key={i} x={i * step} y={200 - (190 * p.v) / top} width={step - 1.6} height={(190 * p.v) / top} />);
  return (
    <svg viewBox="0 0 1200 300" className="block w-full" role="img" aria-label="Gasto mensal da Câmara desde 2009">
      <defs>
        <linearGradient id="lit" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="200"><stop offset="0" stopColor="#ffd68a" /><stop offset="0.45" stopColor="#cf8a26" /><stop offset="1" stopColor="#4a3210" /></linearGradient>
        <linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="white" stopOpacity="0.3" /><stop offset="1" stopColor="white" stopOpacity="0" /></linearGradient>
        <mask id="water"><rect y="203" width="1200" height="97" fill="url(#fade)" /></mask>
      </defs>
      <g fill="url(#lit)">{rects}</g>
      <g mask="url(#water)"><g transform="translate(0 406) scale(1 -1)" fill="url(#lit)">{rects}</g></g>
    </svg>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-20 sm:py-28">
      <h2 className="font-display text-[clamp(44px,6vw,76px)] leading-[0.95] font-medium text-balance">{title}</h2>
      <div className="mt-12">{children}</div>
    </section>
  );
}

const Text = ({ children }: { children: React.ReactNode }) => <p className="max-w-[58ch] text-[16px] leading-relaxed text-muted">{children}</p>;

export default async function Brand() {
  const overview = await pageOverview();
  return (
    <main className="mx-auto max-w-[1240px] overflow-x-clip px-5 sm:px-8">
      <header className="flex min-h-dvh flex-col justify-between pt-8">
        <Logo size={26} />
        <div className="py-14">
          <h1 className="font-display text-[clamp(72px,14vw,196px)] leading-[0.84] font-medium tracking-[-0.01em]">Luz sobre<br />o gasto.</h1>
          <p className="mt-8 max-w-[46ch] text-[18px] leading-relaxed text-muted">
            O kit de marca do Chamber Ledger. A ideia é Brasília à noite: tudo escuro, e a luz só onde está o dado.
          </p>
        </div>
        <Skyline overview={overview} />
      </header>

      <Section title="O símbolo é a cúpula da Câmara, feita de barras.">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div className="grid aspect-[4/3] place-items-center bg-surface"><Symbol size={210} /></div>
          <div className="space-y-5">
            <Text>No Congresso, a cúpula virada para cima é a da Câmara dos Deputados. Aqui ela é um gráfico: sete barras, cada uma com a sua altura.</Text>
            <Text>Uma barra fica acesa. É a despesa que você está olhando, e é a única cor do logo.</Text>
          </div>
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <figure className="sm:col-span-2"><div className="grid h-52 place-items-center bg-surface"><Logo size={36} /></div><figcaption className="mt-3 text-[13px] text-muted">Assinatura principal</figcaption></figure>
          <figure><div className="grid h-52 place-items-center bg-ink"><Symbol size={72} color="#050607" light="#cf8a26" /></div><figcaption className="mt-3 text-[13px] text-muted">Sobre fundo claro</figcaption></figure>
          <figure><div className="grid h-52 place-items-center bg-light"><Symbol size={72} color="#050607" light="#050607" /></div><figcaption className="mt-3 text-[13px] text-muted">Uma cor só</figcaption></figure>
        </div>
        <div className="mt-10 flex flex-wrap items-end gap-x-10 gap-y-6">
          {[56, 36, 24, 16, 10].map((size) => <figure key={size}><Symbol size={size} /><figcaption className="mt-3 text-[13px] text-muted">{size} px de altura</figcaption></figure>)}
          <p className="max-w-[38ch] text-[14px] leading-relaxed text-muted">Abaixo de 18 px, o símbolo troca para cinco barras mais grossas. Em volta dele, deixe livre o espaço de duas barras.</p>
        </div>
      </Section>

      <Section title="Quase tudo é noite.">
        <div className="flex h-44 overflow-hidden" aria-hidden>
          {[["#050607", 46], ["#0c0e10", 22], ["#15181b", 10], ["#f3efe6", 12], ["#cf8a26", 6], ["#a7b4b9", 3], ["#f2b651", 1]].map(([hex, share]) => <span key={hex} style={{ background: String(hex), flexGrow: Number(share), flexBasis: 0, boxShadow: "inset 0 0 0 0.5px #24292d" }} />)}
        </div>
        <p className="mt-3 text-[13px] text-muted">Proporção de cada cor em uma tela.</p>
        <ul className="mt-12 grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {COLORS.map((c) => (
            <li key={c.token}>
              <div className="h-28 border border-line" style={{ background: c.hex }} />
              <h3 className="mt-4 text-[17px] font-semibold">{c.name}</h3>
              <p className="mt-0.5 text-[13px] text-muted">{c.hex}{!c.dark && ` · contraste ${contrast(c.hex, "#0c0e10")}:1`}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{c.use}</p>
            </li>
          ))}
        </ul>
        <div className="mt-14">
          <h3 className="text-[17px] font-semibold">Intensidade</h3>
          <div className="mt-4 flex h-14 gap-[2px]">{RAMP.map((hex) => <span key={hex} className="flex-1" style={{ background: hex }} />)}</div>
          <p className="mt-3 flex justify-between text-[13px] text-muted"><span>menos gasto</span><span>mais gasto</span></p>
        </div>
      </Section>

      <Section title="Título de cinema, texto de jornal.">
        <div className="grid gap-14 lg:grid-cols-2">
          <div>
            <p className="font-display text-[clamp(80px,11vw,150px)] leading-[0.86] font-medium">R$ 3,7<br />bilhões</p>
            <h3 className="mt-8 text-[17px] font-semibold">Sofia Sans Extra Condensed, peso 500</h3>
            <p className="mt-2 max-w-[46ch] text-[14px] leading-relaxed text-muted">Títulos e números grandes, a partir de 28 px. Estreita e alta como os créditos de um filme, cabe um número enorme sem gritar.</p>
          </div>
          <div>
            <p className="text-[clamp(22px,2.4vw,30px)] leading-[1.4]">A pandemia tirou R$ 36 milhões do gasto de 2020. De março a dezembro, ele ficou 20% abaixo do esperado.</p>
            <h3 className="mt-8 text-[17px] font-semibold">Schibsted Grotesk, pesos 400 e 600</h3>
            <p className="mt-2 max-w-[46ch] text-[14px] leading-relaxed text-muted">Todo o resto: texto, botões, tabelas e eixos. Foi desenhada para um grupo de jornais e continua legível em 12 px.</p>
          </div>
        </div>
      </Section>

      <Section title="Na tela, só o dado acende.">
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="border border-line bg-surface p-6 sm:p-8">
            <h3 className="font-display text-[32px] leading-none font-medium">Gasto de 2020 contra o esperado</h3>
            <div className="mt-3 flex gap-5 text-[13px] text-muted">
              <span className="flex items-center gap-2"><i className="size-2.5 bg-accent" />Gasto real</span>
              <span className="flex items-center gap-2"><i className="h-0.5 w-4 bg-second" />Esperado sem a pandemia</span>
            </div>
            <div className="mt-8 grid h-52 grid-cols-12 items-end gap-2" role="img" aria-label="Gasto real e esperado por mês em 2020">
              {overview.pandemic.months.map((p) => (
                <span key={p.m} className="relative h-full">
                  <span className="absolute inset-x-0 bottom-0 bg-accent" style={{ height: `${(100 * p.v) / 28e6}%` }} />
                  {p.expected && <span className="absolute -inset-x-0.5 h-[3px] bg-second shadow-[0_0_0_2px_var(--color-surface)]" style={{ bottom: `${(100 * p.expected) / 28e6}%` }} />}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-col justify-between gap-8 border border-line bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap gap-3">
              <span className="rounded-md bg-light px-5 py-2.5 text-[15px] font-medium text-page">Perguntar</span>
              <span className="rounded-md border border-line px-5 py-2.5 text-[15px]">Ver tabela</span>
            </div>
            <div className="rounded-md border border-line bg-page px-4 py-3 text-[15px] text-muted">Quem mais gastou com combustível em 2024?</div>
            <div className="w-fit rounded-md border border-line bg-raised px-4 py-3"><strong className="block text-[17px] font-semibold">R$ 10.699.116</strong><span className="text-[13px] text-muted">abril de 2020</span></div>
            <p className="text-[14px] leading-relaxed text-muted">Cantos de 6 px nos controles e retos nos painéis. Linhas finas separam; sombra e brilho não decoram.</p>
          </div>
        </div>
      </Section>

      <Section title="Falamos com números, sem acusar.">
        <dl className="grid gap-x-14 gap-y-10 md:grid-cols-2">
          {[
            ["“Gastou 40% acima da mediana do estado.”", "“Gastou de forma suspeita.”"],
            ["“O modelo errou para baixo em novembro.”", "“O modelo apresentou leve divergência.”"],
          ].map(([yes, no]) => (
            <div key={yes} className="space-y-4 border-t border-line pt-6">
              <div><dt className="text-[13px] text-muted">Assim</dt><dd className="mt-1 text-[21px] leading-snug">{yes}</dd></div>
              <div><dt className="text-[13px] text-muted">Assim não</dt><dd className="mt-1 text-[21px] leading-snug text-muted line-through decoration-faint">{no}</dd></div>
            </div>
          ))}
        </dl>
      </Section>
      <footer className="flex items-center justify-between border-t border-line py-10"><Logo size={20} /></footer>
    </main>
  );
}
