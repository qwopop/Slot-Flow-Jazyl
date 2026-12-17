"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { useRef, useState } from "react";
import { errorText, fmtDate, Panel, useCursorLoad, useDash } from "./shared";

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

function LeadPaginationFooter({
  data, nextCursor, loadingMore, moreError, loadMore, t,
}: {
  data: Lead[] | null;
  nextCursor: string | null;
  loadingMore: boolean;
  moreError: unknown;
  loadMore: () => Promise<void>;
  t: ReturnType<typeof useDash>["t"];
}) {
  return (
    <>
      {nextCursor && (
        <div className="mt-4 flex flex-col items-center gap-2">
          {moreError != null && <p className="text-xs text-danger" role="alert">{errorText(t, moreError)}</p>}
          <button
            type="button"
            data-testid="load-more-leads"
            aria-label={loadingMore ? t.dash.leads.loadingMore : moreError != null ? t.common.retry : t.dash.leads.loadMore}
            aria-busy={loadingMore}
            disabled={loadingMore}
            className="btn-secondary btn-sm"
            onClick={() => loadMore()}
          >
            {loadingMore ? t.dash.leads.loadingMore : moreError != null ? t.common.retry : t.dash.leads.loadMore}
          </button>
        </div>
      )}
      {data && data.length > 0 && !nextCursor && (
        <p className="mt-4 text-center text-xs text-muted" role="status" aria-live="polite">{t.dash.leads.endOfList}</p>
      )}
    </>
  );
}

export function LeadsTab() {
  const { api, t, locale, go, reload } = useDash();
  const { data, setData, error, reload: reloadLeads, nextCursor, loadingMore, moreError, loadMore } = useCursorLoad<Lead>("leads", 500);
  const [view, setView] = useState<"table" | "kanban">("table");
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", phone: "", request: "" });
  const [err, setErr] = useState("");
  const pendingStatusIds = useRef(new Set<string>());
  const [statusErrors, setStatusErrors] = useState<Record<string, string>>({});

  function startEdit(l: Lead) {
    setErr("");
    setDraft({ name: l.name ?? "", phone: l.phone ?? "", request: l.request ?? "" });
    setEditId(l.id);
  }
  async function saveEdit(id: string) {
    try {
      await api.patch(`leads/${id}`, draft);
      setData((d) => d?.map((l) => (l.id === id ? { ...l, name: draft.name.trim() || null, phone: draft.phone.trim() || null, request: draft.request.trim() || null } : l)) ?? null);
      setEditId(null);
      reload();
    } catch (e) {
      setErr(errorText(t, e) || t.dash.leads.saveFailed);
    }
  }
  const editFields = (id: string) => (
    <div className="space-y-2" onKeyDown={(e) => { if (e.key === "Escape") setEditId(null); }}>
      <input className="input w-full py-1 text-xs" aria-label={t.dash.leads.name} placeholder={t.dash.leads.name} value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <input className="input w-full py-1 text-xs" aria-label={t.dash.leads.phone} placeholder={t.dash.leads.phone} value={draft.phone} maxLength={40} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
      <textarea className="input w-full py-1 text-xs" rows={2} aria-label={t.dash.leads.request} placeholder={t.dash.leads.request} value={draft.request} maxLength={1000} onChange={(e) => setDraft({ ...draft, request: e.target.value })} />
      <div className="flex items-center gap-2">
        <button type="button" className="btn-primary btn-sm" onClick={() => saveEdit(id)}>{t.dash.leads.save}</button>
        <button type="button" className="text-xs text-muted hover:underline" onClick={() => setEditId(null)}>{t.dash.leads.cancel}</button>
        {err && <span className="text-xs text-red-600" role="alert">{err}</span>}
      </div>
    </div>
  );

  async function setStatus(id: string, status: Lead["status"]) {
    if (pendingStatusIds.current.has(id)) return;
    const previous = data?.find((lead) => lead.id === id)?.status;
    if (!previous || previous === status) return;
    pendingStatusIds.current.add(id);
    setStatusErrors((current) => ({ ...current, [id]: "" }));
    setData((current) => current?.map((lead) => lead.id === id ? { ...lead, status } : lead) ?? null);
    try {
      await api.patch(`leads/${id}`, { status });
    } catch (e) {
      setData((current) => current?.map((lead) => lead.id === id ? { ...lead, status: previous } : lead) ?? null);
      setStatusErrors((current) => ({ ...current, [id]: errorText(t, e) }));
      return;
    } finally {
      pendingStatusIds.current.delete(id);
    }
    await reloadLeads();
  }
  const statusSelect = (l: Lead) => (
    <div>
      <select aria-label={t.dash.leads.status} className="input py-1 text-xs" value={l.status} disabled={pendingStatusIds.current.has(l.id)} onChange={(e) => setStatus(l.id, e.target.value as Lead["status"])}>
        {STATUSES.map((s) => <option key={s} value={s}>{t.dash.leads.statuses[s]}</option>)}
      </select>
      {statusErrors[l.id] && <p className="mt-1 text-xs text-danger" role="alert">{statusErrors[l.id]}</p>}
    </div>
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
          <button type="button" className="btn-secondary btn-sm" onClick={() => api.download("leads/export", "leads.xlsx")}>{t.dash.leads.export}</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => api.download("leads/export.csv", "leads.csv")}>{t.dash.leads.exportCsv}</button>
        </div>
      }
    >
      {!data && !error ? <LoadingLogo label={t.common.loading} size={40} className="py-8" /> : !data && error ? <div className="space-y-2 text-sm" role="alert"><p>{errorText(t, error)}</p><button type="button" className="btn-secondary btn-sm" onClick={() => reloadLeads()}>{t.common.retry}</button></div> : !data?.length ? <p className="text-sm text-muted">{t.dash.leads.empty}</p> : (
        <>
          {error && <div className="mb-3 flex items-center gap-3 text-sm" role="alert"><span>{errorText(t, error)}</span><button type="button" className="btn-secondary btn-sm" onClick={() => reloadLeads()}>{t.common.retry}</button></div>}
          {view === "table" ? (
        <div className="overflow-x-auto">
          <table data-testid="leads-table" className="w-full text-left text-sm">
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
              {data.map((l) => editId === l.id ? (
                <tr key={l.id} data-testid="lead-row">
                  <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted align-top">{fmtDate(locale, l.created_at)}</td>
                  <td className="py-2 pr-3" colSpan={3}>{editFields(l.id)}</td>
                  <td className="py-2 pr-3 align-top">{statusSelect(l)}</td>
                  <td className="py-2" />
                </tr>
              ) : (
                <tr key={l.id} data-testid="lead-row">
                  <td className="whitespace-nowrap py-2 pr-3 text-xs text-muted">{fmtDate(locale, l.created_at)}</td>
                  <td className="py-2 pr-3">{l.name || "—"} {l.is_test && <span className="chip ml-1 py-0">{t.dash.leads.testBadge}</span>}</td>
                  <td className="whitespace-nowrap py-2 pr-3">{l.phone ? <a href={`tel:${l.phone}`} className="text-brand">{l.phone}</a> : "—"}</td>
                  <td className="max-w-xs py-2 pr-3 text-xs">{l.request}</td>
                  <td className="py-2 pr-3">{statusSelect(l)}</td>
                  <td className="whitespace-nowrap py-2">
                    <button type="button" className="mr-3 text-xs text-brand hover:underline" onClick={() => startEdit(l)}>{t.dash.leads.edit}</button>
                    {l.conversation_id && <button type="button" className="text-xs text-brand hover:underline" onClick={() => go("dialogs", l.conversation_id!)}>{t.dash.leads.openDialog}</button>}
                  </td>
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
                  <li key={l.id} data-testid="lead-card" className="card p-3 text-xs">
                    {editId === l.id ? editFields(l.id) : (
                      <>
                        <p className="font-semibold">{l.name || "—"}</p>
                        <p>{l.phone}</p>
                        <p className="mt-1 text-muted">{l.request}</p>
                        <button type="button" className="mt-1 text-brand hover:underline" onClick={() => startEdit(l)}>{t.dash.leads.edit}</button>
                      </>
                    )}
                    <div className="mt-2">{statusSelect(l)}</div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
          )}
          <LeadPaginationFooter data={data} nextCursor={nextCursor} loadingMore={loadingMore} moreError={moreError} loadMore={loadMore} t={t} />
        </>
      )}
    </Panel>
  );
}
