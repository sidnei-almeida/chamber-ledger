/**
 * The Chamber's upturned dome, drawn as the bars of a chart. One bar is lit: the expense
 * being looked at. Below 18 px the version with five bars stays sharp.
 */
export function bars(count: 5 | 7) {
  const [width, pitch] = count === 7 ? [5, 9] : [8, 13];
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - middle) * pitch;
    const depth = 36 * Math.sqrt(1 - (offset / 32) ** 2);
    return { x: 32 + offset - width / 2, width, height: Math.round(depth * 10) / 10, lit: i === middle + 1 };
  });
}

export function Symbol({ size = 28, color = "var(--color-ink)", light = "var(--color-light)" }: { size?: number; color?: string; light?: string }) {
  return (
    <svg width={size * 1.6} height={size} viewBox="0 13 64 40" aria-hidden>
      {bars(size < 18 ? 5 : 7).map((b) => <rect key={b.x} x={b.x} y={15} width={b.width} height={b.height} fill={b.lit ? light : color} />)}
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap" style={{ gap: size * 0.42 }}>
      <Symbol size={size} />
      <span className="font-display leading-none font-medium tracking-[0.005em]" style={{ fontSize: size * 1.24 }}>Chamber Ledger</span>
    </span>
  );
}
