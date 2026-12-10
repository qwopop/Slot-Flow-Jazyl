"use client";

import { useState } from "react";
import { CopyButton, errorText, Panel, useDash, useLoad } from "./shared";

interface Data {
  tools: { id: string; name: string; description: string; url: string; method: string; enabled: boolean }[];
  webhooks: { id: string; url: string; events: string[]; secret: string }[];
  ical_url: string | null;
  mcp_url: string;
  api_base: string;
}
const EVENTS = ["lead.created", "booking.created", "handoff.requested"];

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
      <p className="text-sm text-muted">{t.dash.integrations.soon}</p>
    </div>
  );
}
