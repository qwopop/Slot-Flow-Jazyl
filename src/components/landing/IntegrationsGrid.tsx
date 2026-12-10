"use client";

import { useState } from "react";

interface Item {
  name: string;
  tip: string;
  status: string;
}

/** Integration pills. Hover, focus or tap one: its description shows in a single box below (works on small screens too). */
export function IntegrationsGrid({ items, availableLabel, soonLabel }: { items: Item[]; availableLabel: string; soonLabel: string }) {
  const [open, setOpen] = useState(0);
  const cur = items[open] ?? items[0];
  return (
    <div>
      <ul className="flex flex-wrap justify-center gap-2.5">
        {items.map((it, i) => (
          <li key={it.name}>
            <button
              type="button"
              aria-pressed={open === i}
              onClick={() => setOpen(i)}
              onMouseEnter={() => setOpen(i)}
              onFocus={() => setOpen(i)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${open === i ? "border-brand bg-brand-soft text-brand" : "border-line bg-white hover:border-brand"}`}
            >
              <span className={`h-2 w-2 rounded-full ${it.status === "available" ? "bg-emerald-500" : "bg-amber-400"}`} aria-hidden />
              {it.name}
            </button>
          </li>
        ))}
      </ul>
      {cur && (
        <div className="card mx-auto mt-6 flex min-h-24 max-w-2xl flex-col justify-center gap-1 p-5 text-center" role="status">
          <p className="font-bold">
            {cur.name}
            <span className={`ml-2 rounded-full px-2 py-0.5 align-middle text-[10px] font-bold uppercase ${cur.status === "available" ? "bg-brand-soft text-brand" : "bg-amber-50 text-amber-700"}`}>
              {cur.status === "available" ? availableLabel : soonLabel}
            </span>
          </p>
          <p className="text-sm text-muted">{cur.tip}</p>
        </div>
      )}
    </div>
  );
}
