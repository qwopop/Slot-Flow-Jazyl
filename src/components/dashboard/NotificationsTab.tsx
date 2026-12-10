"use client";

import { CopyButton, fmtDate, Panel, useDash, useLoad } from "./shared";

export function NotifySetup() {
  const { t, info } = useDash();
  const c = t.create;
  if (!info.notify_bot) return <p className="text-sm text-muted">{c.notifyUnavailable}</p>;
  const cmd = `/link ${info.project.notify_code}`;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">{c.notifyHint}</p>
      <a className="btn-primary" href={info.notify_bot.link} target="_blank" rel="noopener noreferrer">{c.notifyOpen} @{info.notify_bot.username}</a>
      <div className="flex flex-wrap items-center gap-2">
        <span>{c.notifyCode}:</span><code className="chip font-mono">{info.project.notify_code}</code>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span>{c.notifyGroup}</span><code className="chip font-mono">{cmd}</code>
        <CopyButton text={cmd} label={t.common.copy} copied={t.common.copied} />
      </div>
    </div>
  );
}

export function NotificationsTab() {
  const { api, t, info, locale, reload } = useDash();
  const feed = useLoad<{ id: string; kind: string; text: string; delivered: boolean; created_at: string }[]>("notifications");
  const n = t.dash.notifications;
  return (
    <div className="space-y-6">
      <Panel title={n.title}>
        <NotifySetup />
        <h3 className="label mt-6">{n.destinations}</h3>
        {!info.notification_destinations.length ? <p className="text-sm text-muted">{n.noDestinations}</p> : (
          <ul className="divide-y divide-line text-sm">
            {info.notification_destinations.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2">
                <span>{d.title || d.chat_id}</span>
                <span className="text-xs text-muted">{fmtDate(locale, d.created_at, false)}</span>
                <button type="button" className="btn-ghost btn-sm ml-auto" onClick={async () => { await api.del(`notifications/destinations/${d.id}`); await reload(); }}>{t.common.remove}</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={n.feed}>
        {!feed.data?.length ? <p className="text-sm text-muted">{n.empty}</p> : (
          <ul className="divide-y divide-line text-sm">
            {feed.data.map((x) => (
              <li key={x.id} className="py-2">
                <div className="flex gap-2 text-xs text-muted">
                  <span>{fmtDate(locale, x.created_at)}</span>
                  <span className="chip">{x.kind}</span>
                  <span>{x.delivered ? n.delivered : n.notDelivered}</span>
                </div>
                <p className="mt-1 whitespace-pre-line">{x.text}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
