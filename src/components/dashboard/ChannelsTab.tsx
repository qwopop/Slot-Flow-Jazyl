"use client";

import { useEffect, useState } from "react";
import { mailPreset } from "@/lib/email-presets";
import { ApiError } from "@/lib/admin-client";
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

interface EmailInfo {
  enabled: boolean;
  address?: string;
  status?: string;
  last_error?: string | null;
  imapHost?: string;
  smtpHost?: string;
  poll_seconds?: number;
}

function EmailPanel() {
  const { api, t, reload } = useDash();
  const w = t.dash.channels.email;
  const [info, setInfo] = useState<EmailInfo | undefined>(undefined);
  const [form, setForm] = useState({ address: "", password: "", imapHost: "", imapPort: "993", smtpHost: "", smtpPort: "465" });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    api.get<EmailInfo>("channels/email").then(setInfo, () => setInfo({ enabled: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fail = (e: unknown) => setErr(e instanceof ApiError && e.code.startsWith("email_") && e.message && e.message !== e.code ? `${errorText(t, e)} (${e.message})` : errorText(t, e));

  function setAddress(address: string) {
    const preset = mailPreset(address);
    // Fill in the servers of well-known providers, unless the user already edited them.
    setForm((x) => (preset && !open ? { ...x, address, imapHost: preset.imapHost, imapPort: String(preset.imapPort), smtpHost: preset.smtpHost, smtpPort: String(preset.smtpPort) } : { ...x, address }));
  }

  async function connect() {
    setBusy(true);
    setErr(null);
    setStatus(null);
    try {
      const d = await api.post<EmailInfo>("channels/email", {
        address: form.address,
        password: form.password,
        ...(form.imapHost ? { imapHost: form.imapHost, imapPort: Number(form.imapPort) || 993 } : {}),
        ...(form.smtpHost ? { smtpHost: form.smtpHost, smtpPort: Number(form.smtpPort) || 465 } : {}),
      });
      setInfo(d);
      setForm((x) => ({ ...x, password: "" }));
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setErr(null);
    setStatus(w.working);
    try {
      const r = await api.post<{ ok: boolean; lastError: string | null }>("channels/email/check");
      setStatus(r.ok ? w.checkOk : f(w.checkBad, { error: r.lastError || "?" }));
      setInfo(await api.get<EmailInfo>("channels/email"));
    } catch (e) {
      setStatus(null);
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : info.enabled ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
            <span>✓ {f(w.connected, { address: info.address ?? "" })}</span>
            {info.status === "error" && <span className="text-danger">{info.last_error}</span>}
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={check}>{w.check}</button>
            <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={async () => { await api.del("channels/email"); setInfo({ enabled: false }); await reload(); }}>{t.dash.channels.disconnect}</button>
            {status && <span role="status">{status}</span>}
          </div>
          <p className="text-xs text-muted">{f(w.note, { seconds: info.poll_seconds ?? 30 })}</p>
        </div>
      ) : (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); connect(); }}>
          <div>
            <label className="label" htmlFor="em-addr">{w.address}</label>
            <input id="em-addr" type="email" className="input" autoComplete="off" placeholder="info@yourbusiness.com" value={form.address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="em-pass">{w.password}</label>
            <input id="em-pass" type="password" className="input" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <p className="text-xs text-muted md:col-span-2">{w.passwordHint}</p>
          <details className="md:col-span-2" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary className="cursor-pointer text-sm font-semibold">{w.advanced}</summary>
            <div className="mt-3 grid gap-3 md:grid-cols-[1fr_6rem_1fr_6rem]">
              <div><label className="label" htmlFor="em-ih">{w.imapHost}</label><input id="em-ih" className="input" value={form.imapHost} onChange={(e) => setForm({ ...form, imapHost: e.target.value })} placeholder="imap.example.com" /></div>
              <div><label className="label" htmlFor="em-ip">{w.port}</label><input id="em-ip" className="input" inputMode="numeric" value={form.imapPort} onChange={(e) => setForm({ ...form, imapPort: e.target.value })} /></div>
              <div><label className="label" htmlFor="em-sh">{w.smtpHost}</label><input id="em-sh" className="input" value={form.smtpHost} onChange={(e) => setForm({ ...form, smtpHost: e.target.value })} placeholder="smtp.example.com" /></div>
              <div><label className="label" htmlFor="em-sp">{w.port}</label><input id="em-sp" className="input" inputMode="numeric" value={form.smtpPort} onChange={(e) => setForm({ ...form, smtpPort: e.target.value })} /></div>
            </div>
          </details>
          <div className="md:col-span-2">
            <button className="btn-primary" disabled={busy || !form.address.includes("@") || !form.password}>{busy ? t.common.loading : w.connect}</button>
          </div>
          <p className="text-xs text-muted md:col-span-2">{f(w.note, { seconds: 30 })}</p>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}

interface WhatsappInfo {
  enabled: boolean;
  number?: string;
  status?: string;
  last_error?: string | null;
  webhook_url?: string;
  verify_token?: string;
}

function WhatsappPanel() {
  const { api, t, reload } = useDash();
  const w = t.dash.channels.wa;
  const [info, setInfo] = useState<WhatsappInfo | undefined>(undefined);
  const [form, setForm] = useState({ phoneNumberId: "", accessToken: "", appSecret: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    api.get<WhatsappInfo>("channels/whatsapp").then(setInfo, () => setInfo({ enabled: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy(true);
    setErr(null);
    setStatus(null);
    try {
      const d = await api.post<WhatsappInfo>("channels/whatsapp", { phoneNumberId: form.phoneNumberId.trim(), accessToken: form.accessToken.trim(), appSecret: form.appSecret.trim() });
      setInfo(d);
      setForm({ phoneNumberId: "", accessToken: "", appSecret: "" });
      await reload();
    } catch (e) {
      setErr(e instanceof ApiError && e.code === "whatsapp_rejected_credentials" && e.message && e.message !== e.code ? `${errorText(t, e)} (${e.message})` : errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setErr(null);
    setStatus(w.working);
    try {
      const r = await api.post<{ ok: boolean; lastError: string | null }>("channels/whatsapp/check");
      setStatus(r.ok ? w.checkOk : f(w.checkBad, { error: r.lastError || "?" }));
      setInfo(await api.get<WhatsappInfo>("channels/whatsapp"));
    } catch (e) {
      setStatus(null);
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : info.enabled ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
            <span>✓ {f(w.connected, { number: info.number ?? "" })}</span>
            {info.status === "error" && <span className="text-danger">{info.last_error}</span>}
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={check}>{w.check}</button>
            <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={async () => { await api.del("channels/whatsapp"); setInfo({ enabled: false }); await reload(); }}>{t.dash.channels.disconnect}</button>
            {status && <span role="status">{status}</span>}
          </div>
          <div className="space-y-3">
            <p className="text-sm font-semibold">{w.finish}</p>
            {[[w.webhookUrl, info.webhook_url ?? ""], [w.verifyToken, info.verify_token ?? ""]].map(([label, value]) => (
              <div key={label}>
                <span className="label">{label}</span>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-xl bg-slate-900 p-3 text-xs text-slate-100">{value}</code>
                  <CopyButton text={value} label={w.copy} copied={w.copied} />
                </div>
              </div>
            ))}
          </div>
          {/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(info.webhook_url ?? "") && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="note">{w.localWarn}</p>}
          <p className="text-xs text-muted">{w.note}</p>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); connect(); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            {w.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="wa-id">{w.phoneNumberId}</label>
              <input id="wa-id" className="input" inputMode="numeric" autoComplete="off" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="wa-secret">{w.appSecret}</label>
              <input id="wa-secret" type="password" className="input" autoComplete="new-password" value={form.appSecret} onChange={(e) => setForm({ ...form, appSecret: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor="wa-token">{w.accessToken}</label>
              <input id="wa-token" type="password" className="input" autoComplete="new-password" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} />
            </div>
          </div>
          <button className="btn-primary" disabled={busy || !/^\d{5,25}$/.test(form.phoneNumberId.trim()) || form.accessToken.trim().length < 20 || form.appSecret.trim().length < 16}>{busy ? t.common.loading : w.connect}</button>
          <p className="text-xs text-muted">{w.note}</p>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}

interface MetaInfo {
  enabled: boolean;
  name?: string;
  status?: string;
  last_error?: string | null;
  webhook_url?: string;
  verify_token?: string;
}

/** Facebook Messenger and Instagram: same Meta webhook setup, only the labels differ. */
function MetaChatPanel({ kind }: { kind: "messenger" | "instagram" }) {
  const { api, t, reload } = useDash();
  const c = t.dash.channels.meta;
  const w = c[kind];
  const [info, setInfo] = useState<MetaInfo | undefined>(undefined);
  const [form, setForm] = useState({ accountId: "", accessToken: "", appSecret: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    api.get<MetaInfo>(`channels/${kind}`).then(setInfo, () => setInfo({ enabled: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy(true);
    setErr(null);
    setStatus(null);
    try {
      const d = await api.post<MetaInfo>(`channels/${kind}`, { accountId: form.accountId.trim(), accessToken: form.accessToken.trim(), appSecret: form.appSecret.trim() });
      setInfo(d);
      setForm({ accountId: "", accessToken: "", appSecret: "" });
      await reload();
    } catch (e) {
      setErr(e instanceof ApiError && e.code === "meta_rejected_credentials" && e.message && e.message !== e.code ? `${errorText(t, e)} (${e.message})` : errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setErr(null);
    setStatus(c.working);
    try {
      const r = await api.post<{ ok: boolean; lastError: string | null }>(`channels/${kind}/check`);
      setStatus(r.ok ? c.checkOk : f(c.checkBad, { error: r.lastError || "?" }));
      setInfo(await api.get<MetaInfo>(`channels/${kind}`));
    } catch (e) {
      setStatus(null);
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : info.enabled ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
            <span>✓ {f(c.connected, { name: info.name ?? "" })}</span>
            {info.status === "error" && <span className="text-danger">{info.last_error}</span>}
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={check}>{c.check}</button>
            <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={async () => { await api.del(`channels/${kind}`); setInfo({ enabled: false }); await reload(); }}>{t.dash.channels.disconnect}</button>
            {status && <span role="status">{status}</span>}
          </div>
          <div className="space-y-3">
            <p className="text-sm font-semibold">{c.finish}</p>
            {[[c.webhookUrl, info.webhook_url ?? ""], [c.verifyToken, info.verify_token ?? ""]].map(([label, value]) => (
              <div key={label}>
                <span className="label">{label}</span>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-xl bg-slate-900 p-3 text-xs text-slate-100">{value}</code>
                  <CopyButton text={value} label={c.copy} copied={c.copied} />
                </div>
              </div>
            ))}
          </div>
          {/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(info.webhook_url ?? "") && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="note">{t.dash.channels.wa.localWarn}</p>}
          <p className="text-xs text-muted">{w.note}</p>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); connect(); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            {w.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="label" htmlFor={`${kind}-id`}>{w.idLabel}</label>
              <input id={`${kind}-id`} className="input" inputMode="numeric" autoComplete="off" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor={`${kind}-secret`}>{c.appSecret}</label>
              <input id={`${kind}-secret`} type="password" className="input" autoComplete="new-password" value={form.appSecret} onChange={(e) => setForm({ ...form, appSecret: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor={`${kind}-token`}>{w.tokenLabel}</label>
              <input id={`${kind}-token`} type="password" className="input" autoComplete="new-password" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} />
            </div>
          </div>
          <button className="btn-primary" disabled={busy || !/^\d{5,25}$/.test(form.accountId.trim()) || form.accessToken.trim().length < 20 || form.appSecret.trim().length < 16}>{busy ? t.common.loading : c.connect}</button>
          <p className="text-xs text-muted">{w.note}</p>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}

/** Viber: one bot token; the webhook is registered for the owner, so there is nothing to copy back. */
function ViberPanel() {
  const { api, t, reload } = useDash();
  const c = t.dash.channels.meta;
  const w = c.viber;
  const [info, setInfo] = useState<MetaInfo | undefined>(undefined);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    api.get<MetaInfo>("channels/viber").then(setInfo, () => setInfo({ enabled: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy(true);
    setErr(null);
    setStatus(null);
    try {
      setInfo(await api.post<MetaInfo>("channels/viber", { token: token.trim() }));
      setToken("");
      await reload();
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setErr(null);
    setStatus(c.working);
    try {
      const r = await api.post<{ ok: boolean; lastError: string | null }>("channels/viber/check");
      setStatus(r.ok ? c.checkOk : f(c.checkBad, { error: r.lastError || "?" }));
      setInfo(await api.get<MetaInfo>("channels/viber"));
    } catch (e) {
      setStatus(null);
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : info.enabled ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
            <span>✓ {f(c.connected, { name: info.name ?? "" })}</span>
            {info.status === "error" && <span className="text-danger">{info.last_error}</span>}
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={check}>{c.check}</button>
            <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={async () => { await api.del("channels/viber"); setInfo({ enabled: false }); await reload(); }}>{t.dash.channels.disconnect}</button>
            {status && <span role="status">{status}</span>}
          </div>
          <p className="text-xs text-muted">{w.note}</p>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); connect(); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            {w.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <div>
            <label className="label" htmlFor="viber-token">{w.tokenLabel}</label>
            <input id="viber-token" type="password" className="input" autoComplete="new-password" value={token} onChange={(e) => setToken(e.target.value)} />
          </div>
          <button className="btn-primary" disabled={busy || !/^[A-Za-z0-9-]{20,100}$/.test(token.trim())}>{busy ? t.common.loading : c.connect}</button>
          <p className="text-xs text-muted">{w.note}</p>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}

interface WaQrInfo {
  enabled: boolean;
  available?: boolean;
  state?: "pairing" | "connecting" | "linked" | "logged_out" | "qr_expired" | "error";
  number?: string | null;
  last_error?: string | null;
  qr?: string | null;
  worker_ok?: boolean;
}

/** WhatsApp on a personal number, linked like WhatsApp Web (QR code). Unofficial: the risks are shown and must be acknowledged. */
function WhatsappQrPanel() {
  const { api, t, reload } = useDash();
  const w = t.dash.channels.waqr;
  const [info, setInfo] = useState<WaQrInfo | undefined>(undefined);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => api.get<WaQrInfo>("channels/whatsapp-qr").then((d) => alive && setInfo(d), () => alive && setInfo((x) => x ?? { enabled: false }));
    load();
    const timer = setInterval(() => !document.hidden && load(), 3000); // the QR code changes every ~20 seconds
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setBusy(true);
    setErr(null);
    try {
      setInfo(await api.post<WaQrInfo>("channels/whatsapp-qr"));
      await reload();
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await api.del("channels/whatsapp-qr");
      setInfo({ enabled: false, available: true });
      setAck(false);
      await reload();
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  const broken = info?.state === "logged_out" || info?.state === "qr_expired" || info?.state === "error";
  return (
    <Panel title={w.title} hint={w.hint}>
      {info === undefined ? (
        <p className="text-sm text-muted">{t.common.loading}</p>
      ) : !info.enabled ? (
        info.available === false ? (
          <p className="text-sm text-muted">{w.disabled}</p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900" role="note">
              <p className="mb-2 font-semibold">{w.warnTitle}</p>
              <ul className="list-disc space-y-1 pl-5">{w.warn.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>{w.ack}</span>
            </label>
            <button type="button" className="btn-primary" disabled={!ack || busy} onClick={start}>{busy ? t.common.loading : w.start}</button>
          </div>
        )
      ) : info.state === "linked" || info.state === "connecting" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft p-3 text-sm">
            <span>✓ {f(w.connected, { number: info.number ?? "" })}</span>
            {info.state === "connecting" && <span role="status">{w.reconnecting}</span>}
            <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={remove}>{busy ? t.common.loading : t.dash.channels.disconnect}</button>
          </div>
          <p className="text-xs text-muted">{w.rules}</p>
          <p className="text-xs text-muted">{w.unlinkHint}</p>
        </div>
      ) : broken ? (
        <div className="space-y-3">
          <p className="rounded-xl bg-red-50 p-3 text-sm text-danger" role="alert">{info.last_error}</p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={busy} onClick={start}>{w.newQr}</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={remove}>{t.dash.channels.disconnect}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {info.worker_ok === false && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="alert">{w.workerDown}</p>}
          <p className="text-sm font-semibold">{w.scanTitle}</p>
          <div className="flex flex-wrap items-start gap-6">
            {info.qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={info.qr} alt="WhatsApp QR code" width={280} height={280} className="rounded-xl border border-slate-200 bg-white" />
            ) : (
              <div className="flex h-[280px] w-[280px] items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-muted">{w.waiting}</div>
            )}
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">{w.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          </div>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={remove}>{w.cancel}</button>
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
      <EmailPanel />
      <WhatsappPanel />
      <WhatsappQrPanel />
      <MetaChatPanel kind="instagram" />
      <MetaChatPanel kind="messenger" />
      <ViberPanel />
    </div>
  );
}
