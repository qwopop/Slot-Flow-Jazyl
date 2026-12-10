"use client";

import { useState } from "react";
import { errorText, f, Panel, useDash } from "./shared";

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

export function ChannelsTab() {
  const { t } = useDash();
  return (
    <div className="space-y-6">
      <Panel title={t.dash.channels.telegram} hint={t.dash.channels.telegramHint}>
        <TelegramConnect />
      </Panel>
      {[t.dash.channels.whatsapp, t.dash.channels.instagram].map((n) => (
        <Panel key={n} title={n}>
          <p className="text-sm text-muted">{t.dash.channels.soon}</p>
        </Panel>
      ))}
    </div>
  );
}
