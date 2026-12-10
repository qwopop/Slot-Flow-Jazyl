"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { makeAdminApi, ApiError } from "@/lib/admin-client";
import { loadBots, saveBot, updateBotName } from "@/lib/bots-storage";
import { AnalyticsTab } from "./AnalyticsTab";
import { AutomationTab } from "./AutomationTab";
import { ChannelsTab } from "./ChannelsTab";
import { DialogsTab } from "./DialogsTab";
import { IntegrationsTab } from "./IntegrationsTab";
import { KnowledgeTab } from "./KnowledgeTab";
import { LeadsTab } from "./LeadsTab";
import { LinkTab } from "./LinkTab";
import { MissingTab } from "./MissingTab";
import { NotificationsTab } from "./NotificationsTab";
import { ScheduleTab } from "./ScheduleTab";
import { SettingsTab } from "./SettingsTab";
import { DashCtx, type ProjectInfo } from "./shared";
import { TestChat } from "./TestChat";
import { UsageMeter, UsageTab } from "./UsageTab";

const TABS = ["dialogs", "leads", "settings", "knowledge", "channels", "automation", "schedule", "integrations", "test", "analytics", "usage", "missing", "notifications", "link"] as const;
type Tab = (typeof TABS)[number];

function readHash(): { tab: Tab; extra?: string } {
  const [tab, extra] = window.location.hash.slice(1).split("/");
  return { tab: (TABS as readonly string[]).includes(tab) ? (tab as Tab) : "dialogs", extra };
}

export function Dashboard({ token, locale, t }: { token: string; locale: Locale; t: Dict }) {
  const api = useMemo(() => makeAdminApi(token), [token]);
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "error">("loading");
  const [view, setView] = useState<{ tab: Tab; extra?: string }>({ tab: "dialogs" });
  const [menu, setMenu] = useState(false);

  const reload = useCallback(async () => {
    try {
      const d = await api.get<ProjectInfo>("project");
      setInfo(d);
      setState("ok");
      const saved = loadBots().find((b) => b.token === token);
      if (!saved) saveBot({ token, name: d.project.name, createdAt: d.project.created_at });
      else if (saved.name !== d.project.name) updateBotName(token, d.project.name);
    } catch (e) {
      setState(e instanceof ApiError && (e.status === 401 || e.status === 404) ? "invalid" : "error");
    }
  }, [api, token]);

  useEffect(() => {
    reload();
    const onHash = () => setView(readHash());
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [reload]);

  const go = useCallback((tab: string, extra?: string) => {
    window.location.hash = extra ? `${tab}/${extra}` : tab;
    setMenu(false);
  }, []);

  if (state === "loading") return <div className="container-x py-20 text-center text-muted">{t.dash.loading}</div>;
  if (state === "invalid" || state === "error" || !info) {
    return (
      <div className="container-x py-20 text-center">
        <p className="text-lg font-semibold">{state === "invalid" ? t.dash.invalidLink : t.common.error}</p>
        <div className="mt-6 flex justify-center gap-3">
          {state === "error" && <button type="button" className="btn-primary" onClick={reload}>{t.common.retry}</button>}
          <Link className="btn-secondary" href={`/${locale}/my-bots`}>{t.common.myBots}</Link>
        </div>
      </div>
    );
  }

  const p = info.project;
  const b = t.dash.banners;
  const banners: { tone: "warn" | "info"; text: string; tab?: Tab }[] = [];
  if (info.kill_switch) banners.push({ tone: "warn", text: b.killSwitch });
  if (p.inactivity_warned_at) banners.push({ tone: "warn", text: b.inactive });
  if (info.usage.quota != null && info.usage.used >= info.usage.quota) banners.push({ tone: "warn", text: b.quota, tab: "usage" });
  if (p.status === "paused" || !p.ai_enabled) banners.push({ tone: "warn", text: b.paused, tab: "settings" });
  if (!info.channels.length) banners.push({ tone: "info", text: b.noChannel, tab: "channels" });
  if (info.llm_provider === "mock") banners.push({ tone: "info", text: b.mock });

  const badge: Partial<Record<Tab, number>> = { dialogs: info.counts.needs_human, leads: info.counts.new_leads, missing: info.counts.unanswered };
  const tab = view.tab;

  return (
    <DashCtx.Provider value={{ api, t, locale, token, info, reload, go }}>
      <div className="container-x py-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <span className={`chip ${p.status === "active" && p.ai_enabled ? "" : "opacity-70"}`}>{p.status === "active" && p.ai_enabled ? t.dash.status.active : t.dash.status.paused}</span>
          <div className="ml-auto w-full max-w-xs"><UsageMeter {...info.usage} /></div>
        </div>
        {banners.map((x) => (
          <div key={x.text} role="status" className={`mb-3 flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm ${x.tone === "warn" ? "border-amber-300 bg-amber-50" : "border-line bg-white"}`}>
            <span>{x.tone === "warn" ? "⚠️" : "ℹ️"} {x.text}</span>
            {x.tab && <button type="button" className="btn-secondary btn-sm ml-auto" onClick={() => go(x.tab!)}>{t.dash.nav[x.tab]}</button>}
          </div>
        ))}
        <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
          <nav aria-label={p.name}>
            <button type="button" className="btn-secondary mb-2 w-full lg:hidden" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰ {t.dash.nav[tab]}</button>
            <ul className={`${menu ? "block" : "hidden"} card p-2 lg:block`}>
              {TABS.map((k) => (
                <li key={k}>
                  <a
                    href={`#${k}`}
                    aria-current={tab === k ? "page" : undefined}
                    onClick={() => setMenu(false)}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${tab === k ? "bg-brand-soft font-semibold text-brand" : "hover:bg-slate-100"}`}
                  >
                    {t.dash.nav[k]}
                    {!!badge[k] && <span className="rounded-full bg-brand px-2 text-xs text-white">{badge[k]}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0">
            {tab === "dialogs" && <DialogsTab key={view.extra} initial={view.extra} />}
            {tab === "leads" && <LeadsTab />}
            {tab === "settings" && <SettingsTab />}
            {tab === "knowledge" && <KnowledgeTab />}
            {tab === "channels" && <ChannelsTab />}
            {tab === "automation" && <AutomationTab />}
            {tab === "schedule" && <ScheduleTab />}
            {tab === "integrations" && <IntegrationsTab />}
            {tab === "test" && <TestChat />}
            {tab === "analytics" && <AnalyticsTab />}
            {tab === "usage" && <UsageTab />}
            {tab === "missing" && <MissingTab />}
            {tab === "notifications" && <NotificationsTab />}
            {tab === "link" && <LinkTab />}
          </div>
        </div>
      </div>
    </DashCtx.Provider>
  );
}
