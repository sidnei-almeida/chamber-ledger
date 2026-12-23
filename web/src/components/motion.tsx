"use client";

import { useEffect, useRef, useState } from "react";

const EASE = {
  out: (p: number) => 1 - (1 - p) ** 4,
  inOut: (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  linear: (p: number) => p,
};

/** Numbers that travel to their new values, from wherever they are, whenever the values change. */
export function useTween(target: number[], { from, duration = 900, delay = 0, ease = "out" }: {
  from?: number[]; duration?: number; delay?: number; ease?: keyof typeof EASE;
} = {}) {
  const [shown, setShown] = useState(() => from ?? target.map(() => 0));
  const latest = useRef(shown);
  const key = target.join();
  useEffect(() => {
    const goal = key.split(",").map(Number), start = latest.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, begin = 0;
    const tick = (now: number) => {
      begin ||= now;
      const p = still ? 1 : Math.min(1, Math.max(0, (now - begin - delay) / duration));
      latest.current = goal.map((value, i) => { const first = start[i] ?? value; return p === 1 ? value : first + (value - first) * EASE[ease](p); });
      setShown(latest.current);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, duration, delay, ease]);
  return shown.length === target.length ? shown : target;
}

/** Goes from 0 to 1 once, when the chart appears. */
export const useEntrance = (duration = 1600, delay = 0, ease: keyof typeof EASE = "inOut") => useTween([1], { duration, delay, ease })[0];

/** The part of an entrance that belongs to item `i` of `n`: each one starts a little after the last. */
export function turn(p: number, i: number, n: number, overlap = 0.5, ease: keyof typeof EASE = "out") {
  const start = n > 1 ? (i / (n - 1)) * (1 - overlap) : 0;
  return EASE[ease](Math.min(1, Math.max(0, (p - start) / overlap)));
}

/** A figure that counts up. The final text holds the space, so that nothing around it moves. */
export function Count({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown] = useTween([value], { duration: 1300 });
  return (
    <span className="relative inline-block">
      <span className="invisible">{format(value)}</span>
      <span aria-hidden className="absolute inset-0">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
