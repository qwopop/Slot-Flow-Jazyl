"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { forgetBot, loadBots, type SavedBot } from "@/lib/bots-storage";

export function MyBots({ locale, t }: { locale: Locale; t: Dict }) {
  const m = t.myBots;
  const [bots, setBots] = useState<SavedBot[] | null>(null);
  const [link, setLink] = useState("");
  const [fromNotice, setFromNotice] = useState(false);

  useEffect(() => {
    setBots(loadBots());
    setFromNotice(new URLSearchParams(window.location.search).has("c"));
  }, []);

  function open(e: React.FormEvent) {
    e.preventDefault();
    const match = link.trim().match(/\/bot\/([A-Za-z0-9_-]{40,100})/) || link.trim().match(/^([A-Za-z0-9_-]{40,100})$/);
    if (match) window.location.href = `/${locale}/bot/${match[1]}`;
  }

  return (
    <div className="container-x max-w-3xl py-12">
      <h1 className="h2">{m.title}</h1>
      <p className="mt-2 text-muted">{m.subtitle}</p>
      {fromNotice && <p className="mt-4 rounded-xl bg-brand-soft p-3 text-sm">{m.notificationHint}</p>}
      <div className="mt-8 space-y-3">
        {bots === null ? null : !bots.length ? (
          <div className="card p-6 text-center">
            <p className="text-muted">{m.empty}</p>
            <Link href={`/${locale}/create`} className="btn-primary mt-4">{t.common.createBot}</Link>
          </div>
        ) : (
          bots.map((b) => (
            <div key={b.token} className="card flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{b.name}</div>
                <div className="text-xs text-muted">{m.created}: {new Date(b.createdAt).toLocaleDateString(locale)}</div>
              </div>
              <Link className="btn-primary btn-sm" href={`/${locale}/bot/${b.token}`}>{m.open}</Link>
              <button type="button" className="btn-ghost btn-sm" onClick={() => { if (window.confirm(m.forgetConfirm)) { forgetBot(b.token); setBots(loadBots()); } }}>{m.forget}</button>
            </div>
          ))
        )}
      </div>
      <form onSubmit={open} className="card mt-8 p-6">
        <label className="label" htmlFor="paste">{m.openLink}</label>
        <div className="flex gap-2">
          <input id="paste" className="input" placeholder={m.openLinkPlaceholder} value={link} onChange={(e) => setLink(e.target.value)} />
          <button className="btn-secondary">{m.open}</button>
        </div>
      </form>
    </div>
  );
}
