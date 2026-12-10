"use client";

import { useState } from "react";

interface Item {
  name: string;
  tip: string;
  status: string;
}

/** Integration tiles with tooltips that open on hover, keyboard focus or tap. */
export function IntegrationsGrid({ items, availableLabel, soonLabel }: { items: Item[]; availableLabel: string; soonLabel: string }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((it, i) => (
        <li key={it.name} className="relative">
          <button
            type="button"
            aria-expanded={open === i}
            aria-describedby={`int-tip-${i}`}
            onClick={() => setOpen(open === i ? null : i)}
            onMouseEnter={() => setOpen(i)}
            onMouseLeave={() => setOpen(null)}
            onFocus={() => setOpen(i)}
            onBlur={() => setOpen(null)}
            className="card flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold transition hover:border-brand"
          >
            <span>{it.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${it.status === "available" ? "bg-brand-soft text-brand" : "bg-amber-50 text-amber-700"}`}>
              {it.status === "available" ? availableLabel : soonLabel}
            </span>
          </button>
          <div
            id={`int-tip-${i}`}
            role="tooltip"
            className={`absolute left-0 right-0 top-full z-10 mt-2 rounded-xl bg-ink p-3 text-xs leading-relaxed text-white shadow-lg transition ${open === i ? "visible opacity-100" : "invisible opacity-0"}`}
          >
            {it.tip}
          </div>
        </li>
      ))}
    </ul>
  );
}
