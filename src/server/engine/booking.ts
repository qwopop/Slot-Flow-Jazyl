import { sql } from "../db";
import type { Project } from "../projects";
import { formatLocal, hhmmToMinutes, zonedParts, zonedToUtc } from "../time";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export interface Slot {
  starts_at: string; // ISO UTC
  local: string; // "YYYY-MM-DD HH:MM" in project timezone
  label: string; // human readable
  range: string; // "09:00-09:30" in project timezone
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Free slots from the project's working hours minus existing bookings. */
export async function freeSlots(
  p: Pick<Project, "id" | "timezone" | "working_hours" | "booking" | "ui_language">,
  opts: { from?: Date; days?: number; durationMinutes?: number; limit?: number; db?: typeof sql } = {},
): Promise<Slot[]> {
  const tz = p.timezone || "Asia/Almaty";
  const slotMin = opts.durationMinutes || p.booking?.slot_minutes || 60;
  const from = opts.from ?? new Date();
  const days = Math.min(opts.days ?? 7, p.booking?.days_ahead || 14);
  const minStart = new Date(from.getTime() + 60 * 60 * 1000); // at least 1h notice
  const until = new Date(from.getTime() + (days + 1) * 86400000);
  const q = opts.db ?? sql;
  const existing = await q`SELECT starts_at, ends_at FROM bookings WHERE project_id = ${p.id} AND status = 'confirmed'
    AND ends_at > ${from} AND starts_at < ${until}`;
  const busy = existing.map((b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()]);
  const out: Slot[] = [];
  const startParts = zonedParts(from, tz);
  for (let d = 0; d <= days && out.length < (opts.limit ?? 30); d++) {
    const dayDate = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + d));
    const y = dayDate.getUTCFullYear();
    const mo = dayDate.getUTCMonth() + 1;
    const da = dayDate.getUTCDate();
    const wd = DAYS[dayDate.getUTCDay()];
    const ranges = p.working_hours?.[wd] ?? [];
    for (const [s, e] of ranges) {
      for (let m = hhmmToMinutes(s); m + slotMin <= hhmmToMinutes(e); m += slotMin) {
        const start = zonedToUtc(y, mo, da, Math.floor(m / 60), m % 60, tz);
        const end = start.getTime() + slotMin * 60000;
        if (start < minStart) continue;
        if (busy.some(([bs, be]) => start.getTime() < be && end > bs)) continue;
        out.push({
          starts_at: start.toISOString(),
          local: `${y}-${pad(mo)}-${pad(da)} ${pad(Math.floor(m / 60))}:${pad(m % 60)}`,
          range: `${pad(Math.floor(m / 60))}:${pad(m % 60)}-${pad(Math.floor((m + slotMin) / 60) % 24)}:${pad((m + slotMin) % 60)}`,
          label: formatLocal(start, tz, p.ui_language === "en" ? "en-GB" : p.ui_language === "kk" ? "kk-KZ" : "ru-RU"),
        });
        if (out.length >= (opts.limit ?? 30)) break;
      }
    }
  }
  return out;
}

/** Does [start, start + duration) fit inside one of the working-hour ranges of that local day? */
function insideWorkingHours(p: Pick<Project, "working_hours">, m: RegExpMatchArray, durationMinutes: number) {
  const wd = DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  const from = +m[4] * 60 + +m[5];
  return (p.working_hours?.[wd] ?? []).some(([s, e]) => from >= hhmmToMinutes(s) && from + durationMinutes <= hhmmToMinutes(e));
}

/** Book a time given as local wall-clock time "YYYY-MM-DDTHH:MM". Verifies it is inside working hours and still free. */
export async function createBooking(
  p: Project,
  args: { startsLocal: string; service?: string; customerName?: string; phone?: string; conversationId?: string; customerId?: string; durationMinutes?: number },
) {
  const m = args.startsLocal.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return { ok: false as const, error: "invalid_time" };
  const tz = p.timezone || "Asia/Almaty";
  const start = zonedToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], tz);
  const dur = args.durationMinutes || p.booking?.slot_minutes || 60;
  const end = new Date(start.getTime() + dur * 60000);
  if (start.getTime() < Date.now()) return { ok: false as const, error: "slot_not_available" };
  // Any start time inside working hours is bookable (10:30 with 60-minute slots too), as long as it does not
  // overlap a confirmed booking: customers name times off the slot grid and expected them to be booked.
  if (!insideWorkingHours(p, m, dur)) return { ok: false as const, error: "slot_not_available" };
  // Check and insert under one per-project lock, so two simultaneous requests for the same
  // slot cannot both pass the overlap check (#5). The check reads through the same
  // transaction connection, so the pool never needs a second connection while the lock is held.
  const b = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"booking:" + p.id}))`;
    const busy = await tx`SELECT 1 FROM bookings WHERE project_id = ${p.id} AND status = 'confirmed' AND starts_at < ${end} AND ends_at > ${start} LIMIT 1`;
    if (busy.length) return null;
    const [row] = await tx`INSERT INTO bookings (project_id, conversation_id, customer_id, service, customer_name, phone, starts_at, ends_at)
      VALUES (${p.id}, ${args.conversationId ?? null}, ${args.customerId ?? null}, ${args.service ?? null}, ${args.customerName ?? null}, ${args.phone ?? null}, ${start}, ${end})
      RETURNING *`;
    return row;
  });
  if (!b) return { ok: false as const, error: "slot_not_available" };
  if (args.conversationId) await sql`UPDATE conversations SET booked = true WHERE id = ${args.conversationId}`;
  return { ok: true as const, booking: b, label: formatLocal(start, tz, p.ui_language === "en" ? "en-GB" : p.ui_language === "kk" ? "kk-KZ" : "ru-RU") };
}

const LOCALE_TAG = { en: "en-GB", kk: "kk-KZ", ru: "ru-RU" } as const;
const CHANNEL_NAMES: Record<string, string> = { telegram: "Telegram", whatsapp: "WhatsApp", whatsapp_qr: "WhatsApp", instagram: "Instagram", messenger: "Messenger", viber: "Viber", web: "Website", email: "Email", test: "Test chat", demo: "Demo" };

export function channelLabel(channel?: string | null, username?: string | null) {
  const name = CHANNEL_NAMES[channel ?? ""] ?? channel ?? "";
  return [name, username ? `@${username.replace(/^@/, "")}` : ""].filter(Boolean).join(" ");
}

/** Human-readable parts of a booking in the business time zone: weekday, date, start/end time, duration. */
export function describeBooking(b: Record<string, unknown>, tz: string, ui: string) {
  const loc = LOCALE_TAG[ui as keyof typeof LOCALE_TAG] ?? "ru-RU";
  const s = new Date(b.starts_at as string | Date);
  const e = new Date(b.ends_at as string | Date);
  const fmt = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(loc, { timeZone: tz, ...o }).format(d);
  const weekday = fmt({ weekday: "long" }, s);
  const parts = zonedParts(s, tz);
  return {
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    date: fmt({ day: "2-digit", month: "2-digit", year: "numeric" }, s),
    isoDate: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
    time: fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, s),
    end: fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, e),
    duration: Math.round((e.getTime() - s.getTime()) / 60000),
  };
}

function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function icsEscape(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** iCalendar feed of confirmed bookings: subscribe to it from Google Calendar ("From URL"). */
export async function bookingsIcs(projectId: string, projectName: string) {
  const rows = await sql`SELECT * FROM bookings WHERE project_id = ${projectId} AND status = 'confirmed' AND starts_at > now() - interval '30 days' ORDER BY starts_at`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SlotFlow//Bookings//EN", `X-WR-CALNAME:${icsEscape(projectName)}`];
  for (const b of rows) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${b.id}@slotflow`,
      `DTSTAMP:${icsDate(new Date(b.created_at))}`,
      `DTSTART:${icsDate(new Date(b.starts_at))}`,
      `DTEND:${icsDate(new Date(b.ends_at))}`,
      `SUMMARY:${icsEscape([b.service, b.customer_name].filter(Boolean).join(" — ") || "Booking")}`,
      `DESCRIPTION:${icsEscape(`Phone: ${b.phone ?? "-"}`)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
