"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { useEffect, useRef, useState } from "react";
import { ChatIllustration, Icon } from "./icons";
import { errorText, fmtDate, useCursorLoad, useDash, useLoad } from "./shared";
import { TraceModal } from "./TraceModal";

interface ConvRow {
  id: string;
  channel: string;
  mode: string;
  needs_human: boolean;
  unread_count: number;
  has_lead: boolean;
  booked: boolean;
  last_message_at: string;
  name: string | null;
  username: string | null;
  phone: string | null;
  external_id?: string;
  last_text: string | null;
}
interface ConvDetail {
  conversation: ConvRow & { language: string | null; handoff_reason: string | null; external_id: string };
  messages: { id: string; direction: string; sender: string; type: string; content: string; is_followup: boolean; created_at: string; has_trace: boolean }[];
  leads: { id: string; name: string; phone: string; request: string; status: string }[];
  bookings: { id: string; service: string; starts_at: string; status: string }[];
  followups: { id: string; step: number; run_at: string }[];
}

const CHANNEL_NAMES: Record<string, string> = { telegram: "Telegram", whatsapp: "WhatsApp", whatsapp_qr: "WhatsApp", instagram: "Instagram", messenger: "Messenger", viber: "Viber", web: "Web", email: "Email", test: "Test", demo: "Demo" };
const FILTERS = ["all", "human", "leads", "unread", "test"] as const;

type ConversationFilter = (typeof FILTERS)[number];

function ConversationSidebar({
  filter, onFilterChange, q, onSearchChange, list, selected, onSelect, t, locale, label,
}: {
  filter: ConversationFilter;
  onFilterChange: (value: ConversationFilter) => void;
  q: string;
  onSearchChange: (value: string) => void;
  list: { data: ConvRow[] | null; error: unknown; loading: boolean; reload: () => Promise<void>; nextCursor: string | null; loadingMore: boolean; moreError: unknown; loadMore: () => Promise<void> };
  selected: string | null;
  onSelect: (id: string) => void;
  t: ReturnType<typeof useDash>["t"];
  locale: string;
  label: (row: ConvRow) => string;
}) {
  return (
    <div className={`card-soft flex min-h-0 flex-col overflow-hidden ${selected ? "hidden lg:flex" : "flex"}`}>
      <div className="space-y-3 p-4 pb-3">
        <div className="flex flex-wrap gap-2" role="tablist">
          {FILTERS.map((x) => (
            <button key={x} type="button" role="tab" aria-selected={filter === x} onClick={() => onFilterChange(x)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${filter === x ? "bg-brand text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200/70"}`}>
              {t.dash.dialogs.filters[x]}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="dlg-search">{t.dash.dialogs.search}</label>
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-[1.15rem] w-[1.15rem] -translate-y-1/2 text-slate-400" />
          <input id="dlg-search" className="input rounded-full py-2.5 pl-11" placeholder={t.dash.dialogs.search} value={q} onChange={(e) => onSearchChange(e.target.value)} />
        </div>
      </div>
      <ul data-testid="conversation-list" className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
        {list.loading && list.data === null && <li className="p-6 text-center text-sm text-muted" role="status">{t.common.loading}</li>}
        {list.error != null && <li className="flex items-center justify-between gap-2 p-3 text-sm text-danger" role="alert"><span>{errorText(t, list.error)}</span><button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => list.reload()}>{t.common.retry}</button></li>}
        {list.data?.length === 0 && !list.loading && !list.error && <li className="p-6 text-center text-sm text-muted">{t.dash.dialogs.empty}</li>}
        {list.data?.map((r) => (
          <li key={r.id} data-testid="conversation-row">
            <button type="button" onClick={() => onSelect(r.id)} aria-current={selected === r.id ? "true" : undefined} className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-colors ${selected === r.id ? "bg-brand-soft" : "hover:bg-slate-50"}`}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-semibold text-brand ring-1 ring-brand/10">{label(r).replace(/^@/, "").charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[15px] font-semibold">{label(r)}</span>
                  <span className="shrink-0 text-xs text-muted">{fmtDate(locale, r.last_message_at)}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{r.last_text}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {r.needs_human && <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-danger">{t.dash.dialogs.needsHuman}</span>}
                  {r.has_lead && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand ring-1 ring-brand/20">{t.dash.dialogs.leadTag}</span>}
                  {r.unread_count > 0 && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-white">{r.unread_count}</span>}
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 ring-1 ring-line">{CHANNEL_NAMES[r.channel] ?? r.channel}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {list.nextCursor && (
        <div className="space-y-2 px-3 pb-3">
          {list.moreError != null && <p className="text-xs text-danger" role="alert">{errorText(t, list.moreError)}</p>}
          <button
            type="button"
            data-testid="load-more-conversations"
            aria-label={list.loadingMore ? t.dash.dialogs.loadingMore : list.moreError != null ? t.common.retry : t.dash.dialogs.loadMore}
            aria-busy={list.loadingMore}
            disabled={list.loadingMore}
            className="btn-secondary btn-sm w-full"
            onClick={() => list.loadMore()}
          >
            {list.loadingMore ? t.dash.dialogs.loadingMore : list.moreError != null ? t.common.retry : t.dash.dialogs.loadMore}
          </button>
        </div>
      )}
      {list.data && list.data.length > 0 && !list.nextCursor && (
        <p className="px-3 pb-3 text-center text-xs text-muted" role="status" aria-live="polite">{t.dash.dialogs.endOfList}</p>
      )}
    </div>
  );
}

export function DialogsTab({ initial }: { initial?: string }) {
  const { api, t, locale, reload: reloadInfo } = useDash();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [selected, setSelected] = useState<string | null>(initial || null);
  const list = useCursorLoad<ConvRow>(`conversations?filter=${filter}&q=${encodeURIComponent(debouncedQ)}`, 200);
  const detail = useLoad<ConvDetail>(selected ? `conversations/${selected}` : null, []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [trace, setTrace] = useState<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQ(q), 300);
    return () => window.clearTimeout(timeout);
  }, [q]);

  // Live-ish updates: poll every 5 s.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return; // nothing to refresh while the browser tab is in the background
      list.reload();
      if (selected) detail.reload();
    }, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, filter, debouncedQ]);

  async function action(kind: "takeover" | "return") {
    if (!selected) return;
    await api.post(`conversations/${selected}/${kind}`);
    await Promise.all([detail.reload(), list.reload(), reloadInfo()]);
  }
  async function send() {
    if (!selected || !text.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api.post(`conversations/${selected}/send`, { text });
      setText("");
      await detail.reload();
    } catch (e) {
      setErr(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  const c = detail.data?.conversation;

  // The message list scrolls on its own; stay pinned to the newest message unless the owner scrolled up to read history.
  const logRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const onLogScroll = () => {
    const el = logRef.current;
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  useEffect(() => {
    pinned.current = true; // opening another conversation starts at the bottom
  }, [selected]);
  const messageCount = detail.data?.messages.length ?? 0;
  useEffect(() => {
    const el = logRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messageCount, selected, detail.data?.conversation.id]);
  const label = (r: { name: string | null; username: string | null; phone: string | null; channel?: string; external_id?: string }) => r.name || (r.username ? `@${r.username}` : r.phone || (r.channel === "web" ? t.dash.dialogs.webVisitor : r.channel === "email" && r.external_id ? r.external_id : "—"));

  return (
    <div className="grid h-[calc(100dvh-14rem)] min-h-[32rem] grid-rows-1 gap-4 lg:grid-cols-[23rem_1fr]">
      <ConversationSidebar
        filter={filter}
        onFilterChange={setFilter}
        q={q}
        onSearchChange={setQ}
        list={list}
        selected={selected}
        onSelect={setSelected}
        t={t}
        locale={locale}
        label={label}
      />

      <div className={`card-soft flex min-h-0 flex-col overflow-hidden ${selected ? "flex" : "hidden lg:flex"}`}>
        {!selected || !c ? (
          selected ? (
            <LoadingLogo label={t.common.loading} size={40} className="m-auto" />
          ) : (
            <div className="m-auto flex flex-col items-center px-6 text-center">
              <ChatIllustration />
              <p className="mt-6 text-2xl font-semibold tracking-tight">{t.dash.dialogs.select}</p>
              <p className="mt-2 max-w-xs text-base text-muted">{t.dash.dialogs.selectHint}</p>
            </div>
          )
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
              <button type="button" className="btn-ghost btn-sm lg:hidden" onClick={() => setSelected(null)}>← {t.common.back}</button>
              <div className="min-w-0">
                <p className="truncate font-semibold">{label(c)}</p>
                <p className="text-xs text-muted">{c.mode === "human" ? t.dash.dialogs.humanMode : t.dash.dialogs.aiMode}</p>
              </div>
              <div className="ml-auto">
                {c.mode === "human" ? (
                  <button type="button" className="btn-primary btn-sm" onClick={() => action("return")}>{t.dash.dialogs.returnToBot}</button>
                ) : (
                  <button type="button" className="btn-secondary btn-sm" onClick={() => action("takeover")}>{t.dash.dialogs.takeover}</button>
                )}
              </div>
            </div>
            <div className="grid min-h-0 flex-1 overflow-hidden xl:grid-cols-[1fr_16rem]">
              <div className="flex min-h-0 flex-col">
                <div ref={logRef} onScroll={onLogScroll} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-slate-50 p-4" role="log">
                  {detail.data!.messages.map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.direction === "in" ? "items-start" : "items-end"}`}>
                      <p className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${m.direction === "in" ? "border border-line bg-white" : m.sender === "owner" ? "bg-slate-800 text-white" : "bg-brand text-white"}`}>
                        {m.content}
                      </p>
                      <span className="mt-0.5 text-[10px] text-muted">
                        {m.direction === "out" && (m.sender === "owner" ? t.dash.dialogs.ownerLabel : t.dash.dialogs.botLabel)}
                        {m.is_followup && ` · ${t.dash.dialogs.followupLabel}`} · {fmtDate(locale, m.created_at)}
                        {m.has_trace && (
                          <button type="button" className="ml-2 text-brand hover:underline" onClick={() => setTrace(m.id)}>{t.dash.dialogs.why}</button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
                <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
                  <div className="flex gap-2">
                    <label htmlFor="owner-msg" className="sr-only">{t.dash.dialogs.composer}</label>
                    <input id="owner-msg" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.dash.dialogs.composer} />
                    <button className="btn-primary" disabled={busy || !text.trim()}>{t.common.send}</button>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{t.dash.dialogs.composerHint}</p>
                  {err && <p className="text-xs text-danger" role="alert">{err}</p>}
                </form>
              </div>
              <aside className="hidden space-y-4 overflow-y-auto border-l border-line p-4 text-sm xl:block">
                <div>
                  <h3 className="label">{t.dash.dialogs.customer}</h3>
                  <p>{label(c)}</p>
                  {c.phone && <p className="text-muted">{t.dash.dialogs.phone}: {c.phone}</p>}
                  <p className="text-muted">{t.dash.dialogs.channel}: {c.channel}</p>
                  {c.language && <p className="text-muted">{t.dash.dialogs.language}: {c.language}</p>}
                  {c.handoff_reason && <p className="mt-2 rounded bg-red-50 p-2 text-xs text-danger">{c.handoff_reason}</p>}
                </div>
                {!!detail.data!.leads.length && (
                  <div>
                    <h3 className="label">{t.dash.dialogs.leads}</h3>
                    {detail.data!.leads.map((l) => <p key={l.id} className="text-xs">{l.name} {l.phone} — {l.request}</p>)}
                  </div>
                )}
                {!!detail.data!.bookings.length && (
                  <div>
                    <h3 className="label">{t.dash.dialogs.bookings}</h3>
                    {detail.data!.bookings.map((b) => <p key={b.id} className="text-xs">{fmtDate(locale, b.starts_at)} {b.service} ({b.status})</p>)}
                  </div>
                )}
                {!!detail.data!.followups.length && (
                  <div>
                    <h3 className="label">{t.dash.dialogs.followups}</h3>
                    {detail.data!.followups.map((x) => <p key={x.id} className="text-xs">#{x.step + 1} · {fmtDate(locale, x.run_at)}</p>)}
                  </div>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
      {trace && <TraceModal messageId={trace} onClose={() => setTrace(null)} />}
    </div>
  );
}
