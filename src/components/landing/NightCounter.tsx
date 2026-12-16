"use client";

import { useEffect, useState } from "react";
import type { Dict } from "@/i18n";

interface Stats {
  lastNightAnswers: number;
  customerMessages: number;
  nightShare: number;
  medianWaitSeconds: number | null;
}

function useStats() {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then(setS)
      .catch(() => setS(null));
  }, []);
  return s;
}

/** "Bots gave N answers last night" — real numbers from the database. */
export function NightCounter({ t, locale }: { t: Dict; locale: string }) {
  const s = useStats();
  const n = s?.lastNightAnswers ?? null;
  return (
    <div className="flex flex-col items-start gap-1 border-t border-line pt-6 sm:flex-row sm:items-baseline sm:gap-3">
      <span className="text-sm font-medium text-muted">{t.counters.title}</span>
      <span className="font-display text-4xl font-bold tabular-nums text-brand" aria-live="polite">
        {n === null ? "..." : n.toLocaleString(locale)}
      </span>
      <span className="text-sm font-medium text-muted">{t.counters.suffix}</span>
      <p className="text-xs text-muted sm:ml-auto sm:max-w-xs">{n === 0 ? t.counters.zero : t.counters.caption}</p>
    </div>
  );
}

export function PlatformStats({ t, locale, dark = false }: { t: Dict; locale: string; dark?: boolean }) {
  const s = useStats();
  if (!s) return null;
  if (!s.customerMessages) return <p className={`text-sm ${dark ? "text-slate-300" : "text-muted"}`}>{t.proof.statsEmpty}</p>;
  const wait = s.medianWaitSeconds === null ? "—" : `${s.medianWaitSeconds} ${t.common.seconds}`;
  const items = [
    { v: s.customerMessages.toLocaleString(locale), l: t.proof.statMessages },
    { v: `${s.nightShare}%`, l: t.proof.statNight },
    { v: wait, l: t.proof.statWait },
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-3 [&>div]:flex [&>div]:flex-col">
      {items.map((i) => (
        <div key={i.l} className={dark ? "rounded-2xl bg-white/5 p-5 ring-1 ring-white/10" : "border-l border-line pl-5"}>
          <dd className={`order-first text-3xl font-semibold tracking-[-0.03em] tabular-nums ${dark ? "text-white" : "text-ink"}`}>{i.v}</dd>
          <dt className={`mt-1 text-sm ${dark ? "text-slate-300" : "text-muted"}`}>{i.l}</dt>
        </div>
      ))}
    </dl>
  );
}
