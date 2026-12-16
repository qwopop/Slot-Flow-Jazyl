"use client";

import { useEffect, useState } from "react";

const START = 20 * 60; // 20:00
const SPAN = 225; // ...to 23:45
const DURATION_MS = 5600; // the length of the sunset in the hero

const show = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The hero's clock: runs from evening to 23:45 once while the sky turns to night (#257). Decorative. */
export function HeroClock() {
  const [m, setM] = useState(0);
  useEffect(() => {
    let raf = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      raf = requestAnimationFrame(() => setM(SPAN));
      return () => cancelAnimationFrame(raf);
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / DURATION_MS);
      setM(Math.round(SPAN * (1 - (1 - k) * (1 - k))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <p aria-hidden className="sf-hero-clock font-semibold leading-none tracking-[-0.05em] tabular-nums">
      {show(START + m)}
    </p>
  );
}
