"use client";

import { useEffect, useState } from "react";
import { CopyButton, errorText, Panel, useDash, useLoad } from "./shared";

type SheetsInfo = { enabled: false } | { enabled: true; connected: boolean; script: string; last_error: string | null; last_sync_at: string | null; synced_count: number };

function SheetsPanel() {
  const { api, t } = useDash();
  const s = t.dash.integrations.sheets;
  const [info, setInfo] = useState<SheetsInfo | undefined>(undefined);
  const [url, setUrl] = useState("");
  const [showScript, setShowScript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<SheetsInfo>("integrations/google-sheets").then((d) => alive && setInfo(d), () => alive && setInfo({ enabled: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(fn: () => Promise<SheetsInfo | { ok: boolean; error?: string | null } | void>, okText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r && "enabled" in r) setInfo(r);
      if (r && "ok" in r && !r.ok) setMsg({ ok: false, text: r.error || t.common.error });
      else if (okText) setMsg({ ok: true, text: okText });
      if (!r || !("enabled" in r)) setInfo(await api.get<SheetsInfo>("integrations/google-sheets"));
    } catch (e) {
      setMsg({ ok: false, text: errorText(t, e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={s.title} hint={s.hint}>
      {info === undefined && <p className="text-sm text-muted">…</p>}
      {info && !info.enabled && <button type="button" className="btn-secondary btn-sm w-fit" disabled={busy} onClick={() => act(() => api.post<SheetsInfo>("integrations/google-sheets"))}>{s.start}</button>}
      {info && info.enabled && (
        <div className="space-y-3">
          {info.connected ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">✓ {s.connected}</p>
              <p className="text-sm text-muted">{s.lastSync}: {info.last_sync_at ? new Date(info.last_sync_at).toLocaleString() : s.never} · {s.rows}: {info.synced_count}</p>
              {info.last_error && <p className="text-sm text-danger">{s.lastError}: {info.last_error}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => { const r = await api.post<{ ok: boolean; error: string | null }>("integrations/google-sheets/check"); return r; }, s.checkOk)}>{s.check}</button>
                <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => { await api.post("integrations/google-sheets/resync"); }, s.resyncDone)}>{s.resync}</button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setShowScript(!showScript)}>{s.showScript}</button>
                <button type="button" className="btn-danger btn-sm ml-auto" disabled={busy} onClick={() => act(() => api.del<SheetsInfo>("integrations/google-sheets"))}>{s.disconnect}</button>
              </div>
            </div>
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-sm">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          )}
          {(!info.connected || showScript) && (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium">{s.script}<CopyButton text={info.script} label={t.common.copy} copied={t.common.copied} /></div>
              <textarea readOnly aria-label={s.script} className="input h-40 w-full font-mono text-xs" value={info.script} onFocus={(e) => e.currentTarget.select()} />
            </div>
          )}
          {!info.connected && (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); act(() => api.post<SheetsInfo>("integrations/google-sheets/connect", { url })); }}>
              <input aria-label={s.urlLabel} className="input min-w-0 flex-1" required type="url" placeholder="https://script.google.com/macros/s/…/exec" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button className="btn-primary btn-sm" disabled={busy}>{s.connect}</button>
            </form>
          )}
          <p className="text-xs text-muted">{s.note}</p>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </Panel>
  );
}

type AirtableInfo = { enabled: false } | { enabled: true; base_id: string; table_name: string; last_error: string | null; last_sync_at: string | null; synced_count: number };

function AirtablePanel() {
  const { api, t } = useDash();
  const a = t.dash.integrations.airtable;
  const [info, setInfo] = useState<AirtableInfo | undefined>(undefined);
  const [form, setForm] = useState({ baseId: "", table: "", token: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<AirtableInfo>("integrations/airtable").then((d) => alive && setInfo(d), () => alive && setInfo({ enabled: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(fn: () => Promise<AirtableInfo | { ok: boolean; error?: string | null } | void>, okText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r && "enabled" in r) setInfo(r);
      if (r && "ok" in r && !r.ok) setMsg({ ok: false, text: r.error || t.common.error });
      else if (okText) setMsg({ ok: true, text: okText });
      if (!r || !("enabled" in r)) setInfo(await api.get<AirtableInfo>("integrations/airtable"));
    } catch (e) {
      setMsg({ ok: false, text: errorText(t, e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={a.title} hint={a.hint}>
      {info === undefined && <p className="text-sm text-muted">…</p>}
      {info && info.enabled && (
        <div className="space-y-2">
          <p className="text-sm font-medium">✓ {a.connected}</p>
          <p className="text-sm text-muted">{info.base_id} · {info.table_name} · {a.lastSync}: {info.last_sync_at ? new Date(info.last_sync_at).toLocaleString() : a.never} · {a.rows}: {info.synced_count}</p>
          {info.last_error && <p className="text-sm text-danger">{a.lastError}: {info.last_error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(() => api.post<{ ok: boolean; error: string | null }>("integrations/airtable/check"), a.checkOk)}>{a.check}</button>
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => { await api.post("integrations/airtable/resync"); }, a.resyncDone)}>{a.resync}</button>
            <button type="button" className="btn-danger btn-sm ml-auto" disabled={busy} onClick={() => act(() => api.del<AirtableInfo>("integrations/airtable"))}>{a.disconnect}</button>
          </div>
        </div>
      )}
      {info && !info.enabled && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => api.post<AirtableInfo>("integrations/airtable", { baseId: form.baseId.trim(), table: form.table.trim(), token: form.token.trim() })); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm">{a.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="at-base">{a.baseLabel}</label>
              <input id="at-base" className="input" autoComplete="off" placeholder="appXXXXXXXXXXXXXX" value={form.baseId} onChange={(e) => setForm({ ...form, baseId: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="at-table">{a.tableLabel}</label>
              <input id="at-table" className="input" autoComplete="off" value={form.table} onChange={(e) => setForm({ ...form, table: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor="at-token">{a.tokenLabel}</label>
              <input id="at-token" type="password" className="input" autoComplete="new-password" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
            </div>
          </div>
          <button className="btn-primary btn-sm" disabled={busy || !/^app[A-Za-z0-9]{14}$/.test(form.baseId.trim()) || !form.table.trim() || form.token.trim().length < 20}>{a.connect}</button>
        </form>
      )}
      {info && <p className="mt-2 text-xs text-muted">{a.note}</p>}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </Panel>
  );
}

interface Data {
  tools: { id: string; name: string; description: string; url: string; method: string; enabled: boolean }[];
  webhooks: { id: string; url: string; events: string[]; secret: string }[];
  ical_url: string | null;
  mcp_url: string;
  api_base: string;
}
const EVENTS = ["lead.created", "booking.created", "handoff.requested"];

interface AmoStage { id: number; name: string }
type AmoInfo = { enabled: false } | {
  enabled: true; base_url: string; account_name: string | null; pipeline_id: number | null;
  status_map: Partial<Record<"new" | "in_progress" | "won" | "lost", number | null>>;
  pipelines: { id: number; name: string; stages: AmoStage[] }[];
  last_error: string | null; last_sync_at: string | null; synced_count: number;
};
const AMO_STATUSES = ["new", "in_progress", "won", "lost"] as const;

function AmoPanel() {
  const { api, t } = useDash();
  const a = t.dash.integrations.amocrm;
  const [info, setInfo] = useState<AmoInfo | undefined>(undefined);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [pipeline, setPipeline] = useState<number | null>(null);
  const [map, setMap] = useState<Partial<Record<(typeof AMO_STATUSES)[number], number | null>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function adopt(d: AmoInfo) {
    setInfo(d);
    if (d.enabled) {
      setPipeline(d.pipeline_id);
      setMap(d.status_map);
    }
  }
  useEffect(() => {
    let alive = true;
    api.get<AmoInfo>("integrations/amocrm").then((d) => alive && adopt(d), () => alive && setInfo({ enabled: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(fn: () => Promise<AmoInfo | { ok: boolean; error?: string | null } | void>, okText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r && "enabled" in r) adopt(r);
      if (r && "ok" in r && !r.ok) setMsg({ ok: false, text: r.error || t.common.error });
      else if (okText) setMsg({ ok: true, text: okText });
      if (!r || !("enabled" in r)) adopt(await api.get<AmoInfo>("integrations/amocrm"));
    } catch (e) {
      setMsg({ ok: false, text: errorText(t, e) });
    } finally {
      setBusy(false);
    }
  }

  const current = info && info.enabled ? info.pipelines.find((p) => p.id === pipeline) : undefined;
  return (
    <Panel title={a.title} hint={a.hint}>
      {info === undefined && <p className="text-sm text-muted">…</p>}
      {info && !info.enabled && (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">{a.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          <form className="grid gap-2 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await api.post<AmoInfo>("integrations/amocrm/connect", { url, token }); setToken(""); return r; }); }}>
            <input aria-label={a.urlLabel} className="input" required placeholder={`${a.urlLabel}: mybiz.amocrm.ru`} value={url} onChange={(e) => setUrl(e.target.value)} />
            <input aria-label={a.tokenLabel} className="input font-mono" required type="password" autoComplete="off" placeholder={a.tokenLabel} value={token} onChange={(e) => setToken(e.target.value)} />
            <button className="btn-primary btn-sm w-fit" disabled={busy}>{a.connect}</button>
          </form>
        </div>
      )}
      {info && info.enabled && (
        <div className="space-y-3">
          <p className="text-sm font-medium">✓ {a.connected}: {info.account_name ? `${info.account_name} · ` : ""}{info.base_url.replace("https://", "")}</p>
          <p className="text-sm text-muted">{a.lastSync}: {info.last_sync_at ? new Date(info.last_sync_at).toLocaleString() : a.never} · {a.rows}: {info.synced_count}</p>
          {info.last_error && <p className="text-sm text-danger">{a.lastError}: {info.last_error}</p>}
          {info.pipelines.length > 0 && (
            <div className="space-y-2">
              <label className="block text-sm"><span className="label">{a.pipeline}</span>
                <select className="input max-w-sm" value={pipeline ?? ""} onChange={(e) => { const id = Number(e.target.value); setPipeline(id); const p = info.pipelines.find((x) => x.id === id); if (p) setMap({ new: p.stages[0]?.id ?? null, in_progress: p.stages[1]?.id ?? p.stages[0]?.id ?? null, won: 142, lost: 143 }); }}>
                  {info.pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {AMO_STATUSES.map((k) => (
                  <label key={k} className="block text-sm"><span className="label">{t.dash.leads.statuses[k]}</span>
                    <select className="input" value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">—</option>
                      {(current?.stages ?? []).map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted">{a.stagesHint}</p>
              <button type="button" className="btn-secondary btn-sm" disabled={busy || !pipeline} onClick={() => act(() => api.put<AmoInfo>("integrations/amocrm", { pipeline_id: pipeline, status_map: map }), a.saved)}>{a.save}</button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(() => api.post<{ ok: boolean; error: string | null }>("integrations/amocrm/check"), a.checkOk)}>{a.check}</button>
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => { await api.post("integrations/amocrm/resync"); }, a.resyncDone)}>{a.resync}</button>
            <button type="button" className="btn-danger btn-sm ml-auto" disabled={busy} onClick={() => act(() => api.del<AmoInfo>("integrations/amocrm"))}>{a.disconnect}</button>
          </div>
          <p className="text-xs text-muted">{a.note}</p>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </Panel>
  );
}

type BxInfo = { enabled: false } | {
  enabled: true; host: string; entity: "lead" | "deal"; pipeline_id: string;
  status_map: Partial<Record<"new" | "in_progress" | "won" | "lost", string | null>>;
  pipelines: { id: string; name: string; stages: { id: string; name: string }[] }[];
  last_error: string | null; last_sync_at: string | null; synced_count: number;
};

function BitrixPanel() {
  const { api, t } = useDash();
  const a = t.dash.integrations.bitrix;
  const [info, setInfo] = useState<BxInfo | undefined>(undefined);
  const [hook, setHook] = useState("");
  const [entity, setEntity] = useState<"lead" | "deal">("lead");
  const [pipeline, setPipeline] = useState("");
  const [map, setMap] = useState<Partial<Record<(typeof AMO_STATUSES)[number], string | null>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function adopt(d: BxInfo) {
    setInfo(d);
    if (d.enabled) {
      setEntity(d.entity);
      setPipeline(d.pipeline_id);
      setMap(d.status_map);
    }
  }
  useEffect(() => {
    let alive = true;
    api.get<BxInfo>("integrations/bitrix24").then((d) => alive && adopt(d), () => alive && setInfo({ enabled: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(fn: () => Promise<BxInfo | { ok: boolean; error?: string | null } | void>, okText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r && "enabled" in r) adopt(r);
      if (r && "ok" in r && !r.ok) setMsg({ ok: false, text: r.error || t.common.error });
      else if (okText) setMsg({ ok: true, text: okText });
      if (!r || !("enabled" in r)) adopt(await api.get<BxInfo>("integrations/bitrix24"));
    } catch (e) {
      setMsg({ ok: false, text: errorText(t, e) });
    } finally {
      setBusy(false);
    }
  }

  const entityPicker = (value: "lead" | "deal", onChange: (v: "lead" | "deal") => void) => (
    <label className="block text-sm"><span className="label">{a.entityLabel}</span>
      <select className="input max-w-sm" value={value} onChange={(e) => onChange(e.target.value as "lead" | "deal")}>
        <option value="lead">{a.entityLead}</option>
        <option value="deal">{a.entityDeal}</option>
      </select>
    </label>
  );
  const current = info && info.enabled ? info.pipelines.find((p) => p.id === pipeline) : undefined;
  return (
    <Panel title={a.title} hint={a.hint}>
      {info === undefined && <p className="text-sm text-muted">…</p>}
      {info && !info.enabled && (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">{a.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await api.post<BxInfo>("integrations/bitrix24/connect", { webhook: hook, entity }); setHook(""); return r; }); }}>
            <input aria-label={a.webhookLabel} className="input font-mono" required type="password" autoComplete="off" placeholder={`${a.webhookLabel}: https://mybiz.bitrix24.com/rest/1/…/`} value={hook} onChange={(e) => setHook(e.target.value)} />
            {entityPicker(entity, setEntity)}
            <button className="btn-primary btn-sm w-fit" disabled={busy}>{a.connect}</button>
          </form>
        </div>
      )}
      {info && info.enabled && (
        <div className="space-y-3">
          <p className="text-sm font-medium">✓ {a.connected}: {info.host}</p>
          <p className="text-sm text-muted">{a.lastSync}: {info.last_sync_at ? new Date(info.last_sync_at).toLocaleString() : a.never} · {a.rows}: {info.synced_count}</p>
          {info.last_error && <p className="text-sm text-danger">{a.lastError}: {info.last_error}</p>}
          <div className="space-y-2">
            {entityPicker(entity, (v) => { setEntity(v); setPipeline(""); setMap({}); })}
            {entity === "deal" && info.entity === "deal" && info.pipelines.length > 0 && (
              <label className="block text-sm"><span className="label">{a.pipeline}</span>
                <select className="input max-w-sm" value={pipeline} onChange={(e) => { setPipeline(e.target.value); setMap({}); }}>
                  {info.pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            {entity === info.entity ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {AMO_STATUSES.map((k) => (
                  <label key={k} className="block text-sm"><span className="label">{t.dash.leads.statuses[k]}</span>
                    <select className="input" value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value || null })}>
                      <option value="">—</option>
                      {(current?.stages ?? []).map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}
            <p className="text-xs text-muted">{a.stagesHint}</p>
            <button type="button" className="btn-secondary btn-sm" disabled={busy || (entity === info.entity && !current)} onClick={() => act(() => api.put<BxInfo>("integrations/bitrix24", { entity, pipeline_id: entity === info.entity ? pipeline : entity === "lead" ? "" : "0", status_map: entity === info.entity ? map : {} }), a.saved)}>{a.save}</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(() => api.post<{ ok: boolean; error: string | null }>("integrations/bitrix24/check"), a.checkOk)}>{a.check}</button>
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => act(async () => { await api.post("integrations/bitrix24/resync"); }, a.resyncDone)}>{a.resync}</button>
            <button type="button" className="btn-danger btn-sm ml-auto" disabled={busy} onClick={() => act(() => api.del<BxInfo>("integrations/bitrix24"))}>{a.disconnect}</button>
          </div>
          <p className="text-xs text-muted">{a.note}</p>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "" : "text-danger"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </Panel>
  );
}

export function IntegrationsTab() {
  const { api, t } = useDash();
  const d = useLoad<Data>("integrations");
  const [tool, setTool] = useState({ name: "", description: "", url: "", method: "POST", secret: "" });
  const [hook, setHook] = useState({ url: "", events: [...EVENTS] });
  const [err, setErr] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setErr(null);
    try {
      await fn();
      await d.reload();
      return true;
    } catch (e) {
      setErr(errorText(t, e));
      return false;
    }
  }

  return (
    <div className="space-y-6">
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <Panel title={t.dash.integrations.connector} hint={t.dash.integrations.connectorHint}>
        {d.data && <div className="flex gap-2"><code className="input truncate text-xs">{d.data.mcp_url}</code><CopyButton text={d.data.mcp_url} label={t.common.copy} copied={t.common.copied} /></div>}
      </Panel>
      <Panel title={t.dash.integrations.api} hint={t.dash.integrations.apiHint}>
        {d.data && <div className="flex gap-2"><code className="input truncate text-xs">{d.data.api_base}</code><CopyButton text={d.data.api_base} label={t.common.copy} copied={t.common.copied} /></div>}
      </Panel>
      <Panel title={t.dash.integrations.tools} hint={t.dash.integrations.toolsHint}>
        <ul className="mb-4 divide-y divide-line">
          {d.data?.tools.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
              <code className="font-semibold">{x.name}</code>
              <span className="truncate text-muted">{x.method} {x.url}</span>
              <button type="button" className="btn-danger btn-sm ml-auto" onClick={() => run(() => api.del(`integrations/tools/${x.id}`))}>{t.common.delete}</button>
            </li>
          ))}
        </ul>
        <form className="grid gap-2 md:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post("integrations/tools", { ...tool, secret: tool.secret || undefined }))) setTool({ name: "", description: "", url: "", method: "POST", secret: "" }); }}>
          <input aria-label={t.dash.integrations.toolName} className="input" required pattern="[a-z][a-z0-9_]{1,40}" placeholder={t.dash.integrations.toolName} value={tool.name} onChange={(e) => setTool({ ...tool, name: e.target.value })} />
          <input aria-label={t.dash.integrations.toolUrl} className="input" required type="url" placeholder={t.dash.integrations.toolUrl} value={tool.url} onChange={(e) => setTool({ ...tool, url: e.target.value })} />
          <input aria-label={t.dash.integrations.toolDescription} className="input md:col-span-2" required placeholder={t.dash.integrations.toolDescription} value={tool.description} onChange={(e) => setTool({ ...tool, description: e.target.value })} />
          <select aria-label="method" className="input" value={tool.method} onChange={(e) => setTool({ ...tool, method: e.target.value })}><option>POST</option><option>GET</option></select>
          <input aria-label={t.dash.integrations.toolSecret} className="input" placeholder={t.dash.integrations.toolSecret} value={tool.secret} onChange={(e) => setTool({ ...tool, secret: e.target.value })} />
          <button className="btn-secondary btn-sm w-fit">+ {t.dash.integrations.addTool}</button>
        </form>
      </Panel>
      <Panel title={t.dash.integrations.webhooks} hint={t.dash.integrations.webhooksHint}>
        <ul className="mb-4 divide-y divide-line">
          {d.data?.webhooks.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="truncate">{w.url}</span>
              <span className="text-xs text-muted">{w.events.join(", ")}</span>
              <CopyButton text={w.secret} label={t.dash.integrations.secret} copied={t.common.copied} />
              <button type="button" className="btn-danger btn-sm ml-auto" onClick={() => run(() => api.del(`integrations/webhooks/${w.id}`))}>{t.common.delete}</button>
            </li>
          ))}
        </ul>
        <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.post("integrations/webhooks", hook))) setHook({ url: "", events: [...EVENTS] }); }}>
          <input aria-label="URL" className="input max-w-md" type="url" required placeholder="https://" value={hook.url} onChange={(e) => setHook({ ...hook, url: e.target.value })} />
          {EVENTS.map((ev) => (
            <label key={ev} className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={hook.events.includes(ev)} onChange={(e) => setHook({ ...hook, events: e.target.checked ? [...hook.events, ev] : hook.events.filter((x) => x !== ev) })} />
              {ev}
            </label>
          ))}
          <button className="btn-secondary btn-sm">+ {t.dash.integrations.addWebhook}</button>
        </form>
      </Panel>
      <AmoPanel />
      <BitrixPanel />
      <SheetsPanel />
      <AirtablePanel />
      <p className="text-sm text-muted">{t.dash.integrations.soon}</p>
    </div>
  );
}
