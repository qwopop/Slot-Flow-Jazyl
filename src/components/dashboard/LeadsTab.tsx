"use client";

import { useState } from "react";
import { fmtDate, Panel, useDash, useLoad } from "./shared";

interface Lead {
  id: string;
  name: string | null;
  phone: string | null;
  request: string | null;
  status: "new" | "in_progress" | "won" | "lost";
  created_at: string;
  conversation_id: string | null;
  is_test: boolean | null;
}
const STATUSES = ["new", "in_progress", "won", "lost"] as const;

export function LeadsTab() {
  const { api, t, locale, go, reload } = useDash();
  const { data, setData } = useLoad<Lead[]>("leads");
  const [view, setView] = useState<"table" | "kanban">("table");

  async function setStatus(id: string, status: Lead["status"]) {
    setData((d) => d?.map((l) => (l.id === id ? { ...l, status } : l)) ?? null);
    await api.patch(`leads/${id}`, { status });
    reload();
  }
  const statusSelect = (l: Lead) => (
    <select aria-label={t.dash.leads.status} className="input py-1 text-xs" value={l.status} onChange={(e) => setStatus(l.id, e.target.value as Lead["status"])}>
      {STATUSES.map((s) => <option key={s} value={s}>{t.dash.leads.statuses[s]}</option>)}
    </select>
  );

  return (
    <Panel
      title={t.dash.nav.leads}
      actions={
        <div className="flex gap-2">
          <div className="flex rounded-full border border-line p-0.5 text-xs">
            {(["table", "kanban"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-3 py-1 ${view === v ? "bg-brand text-white" : "text-muted"}`}>{t.dash.leads[v]}</button>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => api.download("leads/export", "leads.csv")}>{t.dash.leads.export}</button>
        </div>
      }
    >
      {!data ? <p className="text-sm text-muted">{t.common.loading}</p> : !data.length ? <p className="text-sm text-muted">{t.dash.leads.empty}</p> : view === "table" ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr>
                <th className="py-2 pr-3">{t.dash.leads.date}</th>
                <th className="py-2 pr-3">{t.dash.leads.name}</th>
                <th className="py-2 pr-3">{t.dash.leads.phone}</th>
                <th className="py-2 pr-3">{t.dash.leads.request}</th>
                <th className="py-2 pr-3">{t.dash.leads.status}</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{fmtDate(locale, l.created_at)}</td>
                  <td className="py-2 pr-3">{l.name || "—"} {l.is_test && <span className="chip ml-1 py-0">{t.dash.leads.testBadge}</span>}</td>
                  <td className="whitespace-nowrap py-2 pr-3">{l.phone ? <a href={`tel:${l.phone}`} className="text-brand">{l.phone}</a> : "—"}</td>
                  <td className="max-w-xs py-2 pr-3 text-xs">{l.request}</td>
                  <td className="py-2 pr-3">{statusSelect(l)}</td>
                  <td className="py-2">{l.conversation_id && <button type="button" className="text-xs text-brand hover:underline" onClick={() => go("dialogs", l.conversation_id!)}>{t.dash.leads.openDialog}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-4">
          {STATUSES.map((s) => (
            <div key={s} className="rounded-xl bg-slate-50 p-3">
              <h3 className="mb-2 text-xs font-bold uppercase text-muted">{t.dash.leads.statuses[s]} · {data.filter((l) => l.status === s).length}</h3>
              <ul className="space-y-2">
                {data.filter((l) => l.status === s).map((l) => (
                  <li key={l.id} className="card p-3 text-xs">
                    <p className="font-semibold">{l.name || "—"}</p>
                    <p>{l.phone}</p>
                    <p className="mt-1 text-muted">{l.request}</p>
                    <div className="mt-2">{statusSelect(l)}</div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
