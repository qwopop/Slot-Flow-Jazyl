"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { fmtDate, Panel, useDash, useLoad } from "./shared";

interface Row { id: string; question: string; resolved: boolean; created_at: string; conversation_id: string | null }

export function MissingTab() {
  const { api, t, locale, reload, go } = useDash();
  const d = useLoad<Row[]>("unanswered");
  const m = t.dash.missing;
  async function toggle(r: Row) {
    await api.patch(`unanswered/${r.id}`, { resolved: !r.resolved });
    await Promise.all([d.reload(), reload()]);
  }
  return (
    <Panel title={m.title} hint={m.hint}>
      {!d.data?.length ? d.loading ? <LoadingLogo label={t.common.loading} size={40} className="py-8" /> : <p className="text-sm text-muted">{m.empty}</p> : (
        <ul className="divide-y divide-line">
          {d.data.map((r) => (
            <li key={r.id} className={`flex flex-wrap items-center gap-3 py-3 text-sm ${r.resolved ? "opacity-60" : ""}`}>
              <span className="min-w-0 flex-1">“{r.question}”</span>
              <span className="text-xs text-muted">{fmtDate(locale, r.created_at)}</span>
              {r.conversation_id && <button type="button" className="btn-ghost btn-sm" onClick={() => go("dialogs", r.conversation_id!)}>{t.dash.leads.openDialog}</button>}
              <button type="button" className="btn-secondary btn-sm" onClick={() => toggle(r)}>{r.resolved ? m.unresolve : m.resolve}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => go("settings")}>{t.dash.nav.settings}</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => go("knowledge")}>{t.dash.nav.knowledge}</button>
      </div>
    </Panel>
  );
}
