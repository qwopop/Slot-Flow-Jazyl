"use client";

import { LoadingLogo } from "@/components/site/LoadingLogo";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorText, Panel, useDash, useLoad } from "./shared";

interface Row {
  id: string;
  service: string | null;
  customer_name: string | null;
  phone: string | null;
  starts_at: string;
  ends_at: string;
  status: "confirmed" | "cancelled";
  created_at: string;
  conversation_id: string | null;
  channel: string | null;
  username: string | null;
}
type Filter = "upcoming" | "past" | "cancelled" | "all";
const FILTERS: Filter[] = ["upcoming", "past", "cancelled", "all"];
const CHANNELS: Record<string, string> = { telegram: "Telegram", whatsapp: "WhatsApp", whatsapp_qr: "WhatsApp", instagram: "Instagram", messenger: "Messenger", viber: "Viber", web: "Website", email: "Email" };

/** The owner's booking log: client, service, date, weekday and time for every booking the bot made. */
export function BookingsTab() {
  const { api, t, info, locale, go, reload } = useDash();
  const b = t.dash.bookings;
  type BookingLog = { bookings: Row[]; timezone: string; next_cursor: string | null };
  const { data, setData } = useLoad<BookingLog>("bookings/log?limit=2000");
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [q, setQ] = useState("");

  const tz = data?.timezone || info.project.timezone || "Asia/Almaty";
  const tag = locale === "kk" ? "kk-KZ" : locale === "ru" ? "ru-RU" : "en-GB";
  const fmt = useMemo(() => (o: Intl.DateTimeFormatOptions, d: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: tz, ...o }).format(new Date(d)), [tag, tz]);
  const dayKey = (d: Date | string) => fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, d);

  // "Now" is state (not read during render) and refreshed every minute so "today" and "upcoming" stay correct.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const todayKey = dayKey(new Date(now));
  const tomorrowKey = dayKey(new Date(now + 86400000));
  const rows = data?.bookings ?? [];
  const isUpcoming = (r: Row) => r.status === "confirmed" && new Date(r.ends_at).getTime() >= now;

  const stats = {
    today: rows.filter((r) => r.status === "confirmed" && dayKey(r.starts_at) === todayKey).length,
    week: rows.filter((r) => isUpcoming(r) && new Date(r.starts_at).getTime() < now + 7 * 86400000).length,
    upcoming: rows.filter(isUpcoming).length,
  };

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = rows.filter((r) => (filter === "upcoming" ? isUpcoming(r) : filter === "past" ? r.status === "confirmed" && !isUpcoming(r) : filter === "cancelled" ? r.status === "cancelled" : true));
    if (needle) list = list.filter((r) => [r.customer_name, r.phone, r.service, r.username].some((v) => v?.toLowerCase().includes(needle)));
    // Upcoming reads best soonest-first; everything else newest-first (the server already sends newest first).
    return filter === "upcoming" ? [...list].reverse() : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, q, now]);

  async function loadMore() {
    if (!data?.next_cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.get<BookingLog>(`bookings/log?limit=2000&cursor=${encodeURIComponent(data.next_cursor)}`);
      setData((current) => {
        if (!current) return page;
        const known = new Set(current.bookings.map((row) => row.id));
        const appended = page.bookings.filter((row) => !known.has(row.id));
        return { ...current, bookings: [...current.bookings, ...appended], next_cursor: page.next_cursor };
      });
    } catch (e) {
      setMoreError(errorText(t, e));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  async function cancel(id: string) {
    setData((d) => (d ? { ...d, bookings: d.bookings.map((r) => (r.id === id ? { ...r, status: "cancelled" as const } : r)) } : d));
    await api.patch(`bookings/${id}`, { status: "cancelled" });
    reload();
  }

  const noAlerts = !info.notification_destinations.length;
  const th = "whitespace-nowrap py-2 pr-4 font-semibold";

  return (
    <Panel
      title={b.title}
      hint={b.hint.replace("{tz}", tz)}
      actions={<button type="button" className="btn-secondary btn-sm" onClick={() => api.download("bookings/export", "bookings.xlsx")}>{b.export}</button>}
    >
      {noAlerts && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
          <span>⚠️ {b.notifyHint}</span>
          <button type="button" className="btn-secondary btn-sm ml-auto" onClick={() => go("notifications")}>{b.notifyAction}</button>
        </div>
      )}

      <dl className="mb-5 grid gap-3 sm:grid-cols-3">
        {([["today", stats.today], ["week", stats.week], ["upcoming", stats.upcoming]] as const).map(([k, n]) => (
          <div key={k} className="rounded-xl bg-slate-50 px-4 py-3">
            <dd className="text-2xl font-extrabold tabular-nums">{n}</dd>
            <dt className="text-xs text-muted">{b.stats[k]}</dt>
          </div>
        ))}
      </dl>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap rounded-full border border-line p-0.5 text-xs">
          {FILTERS.map((k) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 ${filter === k ? "bg-brand text-white" : "text-muted"}`}>{b.filters[k]}</button>
          ))}
        </div>
        <input aria-label={b.search} className="input max-w-xs flex-1" placeholder={b.search} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {!data ? (
        <LoadingLogo label={t.common.loading} size={40} className="py-8" />
      ) : !rows.length ? (
        <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-muted">{b.empty}</p>
      ) : !shown.length ? (
        <p className="text-sm text-muted">{b.noMatch}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr>
                <th className={th}>{b.cols.date}</th>
                <th className={th}>{b.cols.weekday}</th>
                <th className={th}>{b.cols.time}</th>
                <th className={th}>{b.cols.client}</th>
                <th className={th}>{b.cols.service}</th>
                <th className={th}>{b.cols.channel}</th>
                <th className={th}>{b.cols.status}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => {
                const key = dayKey(r.starts_at);
                const isToday = key === todayKey && r.status === "confirmed";
                const weekday = fmt({ weekday: "long" }, r.starts_at);
                return (
                  <tr key={r.id} className={`${isToday ? "bg-brand-soft/60" : ""} ${r.status === "cancelled" ? "text-muted line-through decoration-slate-300" : ""}`}>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-semibold">
                      {fmt({ day: "2-digit", month: "2-digit", year: "numeric" }, r.starts_at)}
                      {key === todayKey && <span className="chip ml-2 py-0 no-underline">{b.today}</span>}
                      {key === tomorrowKey && <span className="chip ml-2 py-0">{b.tomorrow}</span>}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4">{weekday.charAt(0).toUpperCase() + weekday.slice(1)}</td>
                    <td className="whitespace-nowrap py-2.5 pr-4 tabular-nums">{fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, r.starts_at)}–{fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, r.ends_at)}</td>
                    <td className="py-2.5 pr-4">
                      <span className="font-medium">{r.customer_name || "—"}</span>
                      {r.phone && <a href={`tel:${r.phone}`} className="block whitespace-nowrap text-xs text-brand">{r.phone}</a>}
                    </td>
                    <td className="py-2.5 pr-4">{r.service || "—"}</td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-xs">
                      {r.channel === "test" ? <span className="chip py-0">{b.test}</span> : <>{CHANNELS[r.channel ?? ""] ?? r.channel ?? "—"}{r.username && <span className="block text-muted">@{r.username}</span>}</>}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className={`chip py-0 no-underline ${r.status === "confirmed" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : ""}`}>{b.status[r.status]}</span>
                      <span className="mt-0.5 block whitespace-nowrap text-[11px] text-muted no-underline" title={b.cols.booked}>{b.cols.booked}: {fmt({ day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, r.created_at)}</span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 text-right text-xs">
                      {r.conversation_id && <button type="button" className="block w-full text-right text-brand hover:underline" onClick={() => go("dialogs", r.conversation_id!)}>{b.openDialog}</button>}
                      {r.status === "confirmed" && <button type="button" className="mt-1 block w-full text-right text-muted hover:text-danger" onClick={() => cancel(r.id)}>{t.dash.schedule.cancelBooking}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data?.next_cursor && (
        <div className="mt-4 flex flex-col items-center gap-2">
          {moreError && <p role="alert" className="text-sm text-danger">{moreError}</p>}
          <button type="button" className="btn-secondary btn-sm" onClick={loadMore} disabled={loadingMore} aria-busy={loadingMore}>
            {loadingMore ? b.loadingMore : b.loadMore}
          </button>
        </div>
      )}
    </Panel>
  );
}
