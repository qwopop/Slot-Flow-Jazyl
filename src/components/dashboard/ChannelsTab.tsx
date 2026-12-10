"use client";

import { useEffect, useState } from "react";
import { CopyButton, errorText, f, Panel, useDash } from "./shared";

export function TelegramConnect({ onDone }: { onDone?: (username: string) => void }) {
  const { api, t, info, reload } = useDash();
  const tg = info.channels.find((c) => c.type === "telegram");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [health, setHealth] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ username: string }>("channels/telegram", { token });
      setToken("");
      await reload();
      onDone?.(r.username);
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {tg && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
          <span>✓ {f(t.dash.channels.connected, { username: tg.external_name || "" })}</span>
          {tg.status === "error" && <span className="text-danger">{tg.last_error}</span>}
          <button type="button" className="btn-secondary btn-sm" onClick={async () => {
            const r = await api.get<{ ok: boolean; lastError: string | null }[]>("channels/health");
            setHealth(r[0]?.ok ? t.dash.channels.healthOk : f(t.dash.channels.healthBad, { error: r[0]?.lastError || "?" }));
          }}>{t.dash.channels.health}</button>
          <button type="button" className="btn-danger btn-sm" onClick={async () => { await api.del("channels/telegram"); await reload(); }}>{t.dash.channels.disconnect}</button>
          {health && <span role="status">{health}</span>}
        </div>
      )}
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-muted">
        {t.create.telegramSteps.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); connect(); }}>
        <label htmlFor="tg-token" className="sr-only">Telegram token</label>
        <input id="tg-token" className="input max-w-md font-mono" autoComplete="off" placeholder={t.create.telegramPlaceholder} value={token} onChange={(e) => setToken(e.target.value)} />
        <button className="btn-primary" disabled={busy || token.length < 20}>{busy ? t.common.loading : t.create.telegramConnect}</button>
      </form>
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </div>
  );
}

interface WebInfo {
  enabled: boolean;
  public_key: string;
  snippet: string;
  app_url: string;
  config: { title?: string; greeting?: string; color?: string; position?: "left" | "right" };
}

function WebChatPanel() {
  const { api, t, reload } = useDash();
  const w = t.dash.channels.web;
  const [info, setInfo] = useState<WebInfo | null | undefined>(undefined);
  const [form, setForm] = useState({ title: "", greeting: "", color: "#0f7b63", position: "right" as "left" | "right" });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const apply = (raw: WebInfo | null | undefined) => {
    const d = raw && raw.enabled && raw.public_key ? raw : null; // "not enabled yet" arrives as { enabled: false }
    setInfo(d);
    if (d) setForm({ title: d.config.title ?? "", greeting: d.config.greeting ?? "", color: d.config.color ?? "#0f7b63", position: d.config.position ?? "right" });
  };
  useEffect(() => {
    api.get<WebInfo | null>("channels/web").then(apply, () => setInfo(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(fn: () => Promise<WebInfo | null | void>, ok?: () => void) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fn();
      if (r !== undefined) apply(r);
      await reload();
      ok?.();
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : !info ? (
        <button type="button" className="btn-primary" disabled={busy} onClick={() => run(() => api.post<WebInfo>("channels/web"))}>{w.enable}</button>
      ) : (
        <div className="space-y-6">
          <div>
            <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-muted">{w.steps.map((x) => <li key={x}>{x}</li>)}</ol>
            <p className="label">{w.code}</p>
            <pre className="mb-2 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100"><code>{info.snippet}</code></pre>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={info.snippet} label={w.copy} copied={w.copied} />
              <a className="btn-secondary btn-sm" href={`${info.app_url}/widget/${info.public_key}`} target="_blank" rel="noreferrer">{w.preview}</a>
            </div>
            <p className="mt-2 text-xs text-muted">{w.hostHint}</p>
          </div>

          <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => api.put<WebInfo>("channels/web", { title: form.title, greeting: form.greeting, color: form.color, position: form.position }), () => { setSaved(true); setTimeout(() => setSaved(false), 2000); }); }}>
            <h3 className="font-semibold md:col-span-2">{w.settings}</h3>
            <div>
              <label className="label" htmlFor="wc-title">{w.name}</label>
              <input id="wc-title" className="input" maxLength={60} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <p className="mt-1 text-xs text-muted">{w.nameHint}</p>
            </div>
            <div>
              <label className="label" htmlFor="wc-color">{w.color}</label>
              <div className="flex items-center gap-3">
                <input id="wc-color" type="color" className="h-10 w-14 cursor-pointer rounded border border-line bg-white p-1" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
                <select aria-label={w.position} className="input max-w-40" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value as "left" | "right" })}>
                  <option value="right">{w.right}</option>
                  <option value="left">{w.left}</option>
                </select>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor="wc-greeting">{w.greeting}</label>
              <input id="wc-greeting" className="input" maxLength={300} value={form.greeting} onChange={(e) => setForm({ ...form, greeting: e.target.value })} />
              <p className="mt-1 text-xs text-muted">{w.greetingHint}</p>
            </div>
            <div className="flex items-center gap-3 md:col-span-2">
              <button className="btn-primary" disabled={busy}>{w.save}</button>
              {saved && <span className="text-sm text-brand" role="status">✓ {w.saved}</span>}
              <button type="button" className="btn-danger btn-sm ml-auto" disabled={busy} onClick={() => run(async () => { await api.del("channels/web"); return null; })}>{w.disable}</button>
            </div>
          </form>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}

export function ChannelsTab() {
  const { t } = useDash();
  return (
    <div className="space-y-6">
      <Panel title={t.dash.channels.telegram} hint={t.dash.channels.telegramHint}>
        <TelegramConnect />
      </Panel>
      <WebChatPanel />
      {[t.dash.channels.whatsapp, t.dash.channels.instagram].map((n) => (
        <Panel key={n} title={n}>
          <p className="text-sm text-muted">{t.dash.channels.soon}</p>
        </Panel>
      ))}
    </div>
  );
}
