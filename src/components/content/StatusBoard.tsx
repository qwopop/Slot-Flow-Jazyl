"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { useEffect, useState } from "react";
import type { Dict } from "@/i18n";

interface Health { database?: string; worker?: string; ai?: string; queue_backlog?: number; time?: string }

/** Still waiting for the first answer of the health check. */
const isChecking = (health: unknown, failed: boolean) => !health && !failed;

export function StatusBoard({ t, locale }: { t: Dict["pages"]["status"]; locale: string }) {
  const [h, setH] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/health", { cache: "no-store" }).then((r) => r.json()).then((d) => live && (setH(d), setFailed(false))).catch(() => live && setFailed(true));
    load();
    const id = setInterval(load, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);
  const word = (ok: boolean | null) => (ok === null ? "…" : ok ? t.ok : t.down);
  const rows: [string, boolean | null, string?][] = [
    [t.database, failed ? false : h ? h.database === "ok" : null],
    [t.worker, failed ? false : h ? h.worker === "ok" : null],
    [t.ai, failed ? false : h ? h.ai !== "paused" : null, h?.ai],
    [t.backlog, h ? (h.queue_backlog ?? 0) < 50 : null, h ? String(h.queue_backlog ?? 0) : undefined],
  ];
  return (
    <div className="card max-w-xl divide-y divide-line">
      <LoadingLogo show={isChecking(h, failed)} size={40} className="py-6" />
      {rows.map(([label, ok, extra]) => (
        <div key={label} className="flex items-center gap-3 p-4">
          <span aria-hidden className={`h-3 w-3 rounded-full ${ok === null ? "bg-slate-300" : ok ? "bg-emerald-600" : "bg-red-600"}`} />
          <span className="font-semibold">{label}</span>
          <span className="ml-auto text-sm">{word(ok)}{extra ? ` · ${extra}` : ""}</span>
        </div>
      ))}
      {h?.time && <p className="p-4 text-xs text-muted">{t.checked.replace("{time}", new Date(h.time).toLocaleTimeString(locale))}</p>}
    </div>
  );
}
