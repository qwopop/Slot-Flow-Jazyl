"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Dict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { makeAdminApi, ApiError } from "@/lib/admin-client";
import { loadBots, saveBot, updateBotName } from "@/lib/bots-storage";
import { useHash } from "@/lib/browser-hooks";
import { DialogsTab } from "./DialogsTab";
import { Icon } from "./icons";
import { LeadsTab } from "./LeadsTab";
import { DashCtx, type ProjectInfo } from "./shared";
import { UsageMeter, UsageTab } from "./UsageTab";

// Tabs are loaded on demand, so the dashboard opens faster and only ships the code of the tab you use.
const tabLoading = () => <LoadingLogo size={40} className="py-10" />;
const AnalyticsTab = dynamic(() => import("./AnalyticsTab").then((m) => m.AnalyticsTab), { loading: tabLoading });
const AutomationTab = dynamic(() => import("./AutomationTab").then((m) => m.AutomationTab), { loading: tabLoading });
const BookingsTab = dynamic(() => import("./BookingsTab").then((m) => m.BookingsTab), { loading: tabLoading });
const ChannelsTab = dynamic(() => import("./ChannelsTab").then((m) => m.ChannelsTab), { loading: tabLoading });
const IntegrationsTab = dynamic(() => import("./IntegrationsTab").then((m) => m.IntegrationsTab), { loading: tabLoading });
const KnowledgeTab = dynamic(() => import("./KnowledgeTab").then((m) => m.KnowledgeTab), { loading: tabLoading });
const LinkTab = dynamic(() => import("./LinkTab").then((m) => m.LinkTab), { loading: tabLoading });
const MissingTab = dynamic(() => import("./MissingTab").then((m) => m.MissingTab), { loading: tabLoading });
const NotificationsTab = dynamic(() => import("./NotificationsTab").then((m) => m.NotificationsTab), { loading: tabLoading });
const ScheduleTab = dynamic(() => import("./ScheduleTab").then((m) => m.ScheduleTab), { loading: tabLoading });
const SettingsTab = dynamic(() => import("./SettingsTab").then((m) => m.SettingsTab), { loading: tabLoading });
const TestChat = dynamic(() => import("./TestChat").then((m) => m.TestChat), { loading: tabLoading });

const TABS = ["dialogs", "leads", "bookings", "settings", "knowledge", "channels", "automation", "schedule", "integrations", "test", "analytics", "usage", "missing", "notifications", "link"] as const;
type Tab = (typeof TABS)[number];

function parseHash(hash: string): { tab: Tab; extra?: string } {
  const [tab, extra] = hash.slice(1).split("/");
  return { tab: (TABS as readonly string[]).includes(tab) ? (tab as Tab) : "dialogs", extra };
}

export function Dashboard({ token, locale, t }: { token: string; locale: Locale; t: Dict }) {
  const api = useMemo(() => makeAdminApi(token), [token]);
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "invalid" | "error">("loading");
  const hash = useHash();
  const view = useMemo(() => parseHash(hash), [hash]);
  const [menu, setMenu] = useState(false);

  const reload = useCallback(
    () =>
      api.get<ProjectInfo>("project").then(
        (d) => {
          setInfo(d);
          setState("ok");
          const saved = loadBots().find((b) => b.token === token);
          if (!saved) saveBot({ token, name: d.project.name, createdAt: d.project.created_at });
          else if (saved.name !== d.project.name) updateBotName(token, d.project.name);
        },
        (e) => setState(e instanceof ApiError && (e.status === 401 || e.status === 404) ? "invalid" : "error"),
      ),
    [api, token],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  const go = useCallback((tab: string, extra?: string) => {
    window.location.hash = extra ? `${tab}/${extra}` : tab;
    setMenu(false);
  }, []);

  if (state === "loading") return <LoadingLogo label={t.dash.loading} size={64} className="container-x py-20" />;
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
      <div className="bg-gradient-to-b from-[#eef9f4] via-[#f6fbf9] to-page">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-3xl font-bold tracking-tight">{p.name}</h1>
          {(() => {
            const on = p.status === "active" && p.ai_enabled;
            return (
              <span className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium ${on ? "border-brand/15 bg-brand-soft text-brand-dark" : "border-line bg-white text-muted"}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${on ? "bg-brand" : "bg-slate-400"}`} />
                {on ? t.dash.status.active : t.dash.status.paused}
              </span>
            );
          })()}
          <div className="ml-auto w-full max-w-xs"><UsageMeter {...info.usage} /></div>
        </div>
        {banners.map((x) => (
          <div key={x.text} role="status" className={`mb-3 flex flex-wrap items-center gap-3 rounded-2xl border p-3 text-sm ${x.tone === "warn" ? "border-amber-300 bg-amber-50" : "border-line bg-white"}`}>
            <span>{x.tone === "warn" ? "⚠️" : "ℹ️"} {x.text}</span>
            {x.tab && <button type="button" className="btn-secondary btn-sm ml-auto" onClick={() => go(x.tab!)}>{t.dash.nav[x.tab]}</button>}
          </div>
        ))}
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <nav aria-label={p.name} className="lg:sticky lg:top-4 lg:self-start">
            <button type="button" className="btn-secondary mb-2 w-full lg:hidden" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰ {t.dash.nav[tab]}</button>
            <ul className={`${menu ? "block" : "hidden"} card-soft p-2 lg:block lg:border-transparent lg:bg-transparent lg:p-0 lg:shadow-none`}>
              {TABS.map((k) => (
                <li key={k}>
                  <a
                    href={`#${k}`}
                    aria-current={tab === k ? "page" : undefined}
                    onClick={() => setMenu(false)}
                    className={`flex items-center gap-3 rounded-2xl px-4 py-2.5 text-[15px] transition-colors ${tab === k ? "bg-brand-soft font-semibold text-brand-dark" : "text-slate-600 hover:bg-white/80 hover:text-ink"}`}
                  >
                    <Icon name={k} className={`h-[1.15rem] w-[1.15rem] shrink-0 ${tab === k ? "text-brand" : "text-slate-500"}`} />
                    <span className="min-w-0 flex-1 break-words leading-snug">{t.dash.nav[k]}</span>
                    {!!badge[k] && <span className="rounded-full bg-brand px-2 text-xs text-white">{badge[k]}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0">
            {tab === "dialogs" && <DialogsTab key={view.extra} initial={view.extra} />}
            {tab === "leads" && <LeadsTab />}
            {tab === "bookings" && <BookingsTab />}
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
      </div>
    </DashCtx.Provider>
  );
}
