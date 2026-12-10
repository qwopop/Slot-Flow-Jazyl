"use client";

import { useState } from "react";
import { replaceToken } from "@/lib/bots-storage";
import { CopyButton, errorText, Panel, useDash } from "./shared";

export function downloadLink(title: string, name: string, url: string) {
  const blob = new Blob([`${title}\n${name}\n\n${url}\n`], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `slotflow-${name.toLowerCase().replace(/[^a-z0-9а-яёәіңғүұқөһ]+/gi, "-").slice(0, 40) || "bot"}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function LinkTab() {
  const { api, t, token, locale, info } = useDash();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const url = typeof window !== "undefined" ? `${window.location.origin}/${locale}/bot/${token}` : "";
  const l = t.dash.link;
  async function rotate() {
    if (!window.confirm(l.regenerateConfirm)) return;
    try {
      const r = await api.post<{ token: string }>("token/rotate");
      replaceToken(token, r.token);
      setMsg(l.regenerated);
      window.location.replace(`/${locale}/bot/${r.token}#link`);
    } catch (e) {
      setErr(errorText(t, e));
    }
  }
  return (
    <Panel title={l.title} hint={l.hint}>
      {msg && <p className="mb-3 rounded-lg bg-brand-soft p-3 text-sm" role="status">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <code className="input truncate text-xs">{url}</code>
        <CopyButton text={url} label={t.common.copy} copied={t.common.copied} />
        <button type="button" className="btn-secondary btn-sm" onClick={() => downloadLink(t.create.linkFileTitle, info.project.name, url)}>{t.common.download}</button>
      </div>
      <p className="mt-3 text-sm text-danger">{l.danger}</p>
      <button type="button" className="btn-danger mt-4" onClick={rotate}>{l.regenerate}</button>
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </Panel>
  );
}
