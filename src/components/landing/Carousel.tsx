"use client";

import { useRef } from "react";

/** Accessible horizontal carousel: scroll-snap + prev/next buttons + arrow keys. */
export function Carousel({ children, label, prev, next }: { children: React.ReactNode; label: string; prev: string; next: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (dir: number) => ref.current?.scrollBy({ left: dir * (ref.current.clientWidth * 0.8), behavior: "smooth" });
  return (
    <div role="region" aria-roledescription="carousel" aria-label={label}>
      <div
        ref={ref}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(1);
          if (e.key === "ArrowLeft") move(-1);
        }}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [scrollbar-width:thin]"
      >
        {children}
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => move(-1)} aria-label={prev}>←</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => move(1)} aria-label={next}>→</button>
      </div>
    </div>
  );
}
