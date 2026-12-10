"use client";

import { useState } from "react";
import { CopyButton, fmtDate, Panel, SaveBar, Toggle, useDash, useLoad, useSaver } from "./shared";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

interface BookingsData {
  bookings: { id: string; service: string | null; customer_name: string | null; phone: string | null; starts_at: string; status: string }[];
  slots: { starts_at: string; label: string }[];
  ical_url: string | null;
}

export function ScheduleTab() {
  const { api, t, info, locale, reload, go } = useDash();
  const [hours, setHours] = useState(info.project.working_hours);
  const [booking, setBooking] = useState(info.project.booking);
  const saver = useSaver();
  const data = useLoad<BookingsData>("bookings");

  async function save() {
    const ok = await saver.run(() => api.patch("project", { working_hours: hours, booking }));
    if (ok) {
      reload();
      data.reload();
    }
  }

  return (
    <div className="space-y-6">
      <Panel title={t.dash.schedule.title}>
        <div className="space-y-2">
          {DAYS.map((d) => {
            const r = hours[d]?.[0];
            return (
              <div key={d} className="flex flex-wrap items-center gap-3">
                <span className="w-10 text-sm font-semibold">{t.dash.schedule.days[d]}</span>
                <Toggle checked={!!r} onChange={(v) => setHours({ ...hours, [d]: v ? [["09:00", "18:00"]] : [] })} label={r ? "" : t.dash.schedule.closed} />
                {r && (
                  <>
                    <input aria-label={`${d} from`} type="time" className="input w-32" value={r[0]} onChange={(e) => setHours({ ...hours, [d]: [[e.target.value, r[1]]] })} />
                    <span>—</span>
                    <input aria-label={`${d} to`} type="time" className="input w-32" value={r[1]} onChange={(e) => setHours({ ...hours, [d]: [[r[0], e.target.value]] })} />
                  </>
                )}
              </div>
            );
          })}
        </div>
        <h3 className="label mt-6">{t.dash.schedule.booking}</h3>
        <Toggle checked={booking.enabled} onChange={(v) => setBooking({ ...booking, enabled: v })} label={t.dash.schedule.bookingEnabled} />
        <div className="mt-3 flex flex-wrap gap-4">
          <div>
            <label className="label" htmlFor="slot">{t.dash.schedule.slot}</label>
            <input id="slot" type="number" min={10} max={480} className="input w-32" value={booking.slot_minutes} onChange={(e) => setBooking({ ...booking, slot_minutes: Number(e.target.value) })} />
          </div>
          <div>
            <label className="label" htmlFor="ahead">{t.dash.schedule.daysAhead}</label>
            <input id="ahead" type="number" min={1} max={60} className="input w-32" value={booking.days_ahead} onChange={(e) => setBooking({ ...booking, days_ahead: Number(e.target.value) })} />
          </div>
        </div>
        <SaveBar t={t} onSave={save} {...saver} />
      </Panel>
      <Panel title={t.dash.schedule.upcoming} actions={<button type="button" className="btn-secondary btn-sm" onClick={() => go("bookings")}>{t.dash.nav.bookings}</button>}>
        {!data.data?.bookings.length ? <p className="text-sm text-muted">{t.dash.schedule.noBookings}</p> : (
          <ul className="divide-y divide-line">
            {data.data.bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="font-semibold">{fmtDate(locale, b.starts_at)}</span>
                <span>{b.service}</span>
                <span className="text-muted">{b.customer_name} {b.phone}</span>
                <span className="chip">{b.status}</span>
                {b.status === "confirmed" && (
                  <button type="button" className="btn-ghost btn-sm ml-auto" onClick={async () => { await api.patch(`bookings/${b.id}`, { status: "cancelled" }); data.reload(); }}>{t.dash.schedule.cancelBooking}</button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!!data.data?.slots.length && (
          <>
            <h3 className="label mt-4">{t.dash.schedule.freeSlots}</h3>
            <div className="flex flex-wrap gap-2">{data.data.slots.slice(0, 12).map((s) => <span key={s.starts_at} className="chip">{s.label}</span>)}</div>
          </>
        )}
        {data.data?.ical_url && (
          <div className="mt-4">
            <p className="label">{t.dash.schedule.ical}</p>
            <div className="flex gap-2"><code className="input truncate text-xs">{data.data.ical_url}</code><CopyButton text={data.data.ical_url} label={t.common.copy} copied={t.common.copied} /></div>
          </div>
        )}
      </Panel>
    </div>
  );
}
