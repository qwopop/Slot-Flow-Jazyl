"use client";

import { useState } from "react";
import { errorText, f, Panel, useDash, useLoad } from "./shared";

interface Data {
  today: { used: number; quota: number | null };
  history: { day: string; ai_replies: number; tokens_in: number; tokens_out: number; cost_usd: number }[];
  byConversation: { id: string; name: string | null; username: string | null; channel: string; replies: number; cost: number }[];
  has_own_api_key: boolean;
}

export function UsageMeter({ used, quota }: { used: number; quota: number | null }) {
  const { t } = useDash();
  const pct = quota ? Math.min(100, (used / quota) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 text-[15px] text-slate-700">{quota ? f(t.dash.usageMeter, { used, quota }) : f(t.dash.usageUnlimited, { used })}</div>
      {quota != null && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/70" role="meter" aria-valuemin={0} aria-valuemax={quota} aria-valuenow={used}>
          <div className={`h-full rounded-full ${pct >= 90 ? "bg-danger" : "bg-brand"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function UsageTab() {
  const { api, t, reload, go } = useDash();
  const d = useLoad<Data>("usage");
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const u = t.dash.usage;
  async function run(fn: () => Promise<unknown>) {
    setErr(null);
    try {
      await fn();
      setKey("");
      await Promise.all([d.reload(), reload()]);
    } catch (e) {
      setErr(errorText(t, e));
    }
  }
  return (
    <div className="space-y-6">
      <Panel title={u.today}>
        {d.data && <UsageMeter {...d.data.today} />}
        {d.data?.today.quota != null && <p className="mt-3 text-sm text-muted">{f(u.limitNote, { quota: d.data.today.quota })}</p>}
        <p className="mt-2 text-sm text-muted">{u.noPayments}</p>
      </Panel>
      <Panel title={u.ownKey} hint={u.ownKeyHint}>
        {d.data?.has_own_api_key ? (
          <div className="flex items-center gap-3 text-sm">
            <span>✓ {u.ownKeySet}</span>
            <button type="button" className="btn-danger btn-sm" onClick={() => run(() => api.del("api-key"))}>{u.removeKey}</button>
          </div>
        ) : (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => api.put("api-key", { key })); }}>
            <label htmlFor="own-key" className="sr-only">{u.ownKey}</label>
            <input id="own-key" type="password" autoComplete="off" className="input max-w-md font-mono" placeholder={u.ownKeyPlaceholder} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-primary" disabled={key.length < 20}>{u.saveKey}</button>
          </form>
        )}
        {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
      </Panel>
      <Panel title={u.history}>
        {!d.data?.history.length ? <p className="text-sm text-muted">{t.dash.analytics.empty}</p> : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="py-1">{u.day}</th><th>{u.replies}</th><th>{u.tokens}</th><th>{u.cost}</th></tr></thead>
              <tbody>
                {[...d.data.history].reverse().map((h) => (
                  <tr key={h.day} className="border-t border-line tabular-nums">
                    <td className="py-1">{h.day}</td><td>{h.ai_replies}</td><td>{(h.tokens_in + h.tokens_out).toLocaleString()}</td><td>${h.cost_usd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title={u.byConversation}>
        {!d.data?.byConversation.length ? <p className="text-sm text-muted">{t.dash.analytics.empty}</p> : (
          <ul className="divide-y divide-line text-sm">
            {d.data.byConversation.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <button type="button" className="underline" onClick={() => go("dialogs", c.id)}>{c.name || (c.username ? `@${c.username}` : c.id.slice(0, 8))}</button>
                <span className="chip">{c.channel}</span>
                <span className="ml-auto tabular-nums">{c.replies} · ${c.cost.toFixed(4)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
