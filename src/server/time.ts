/** Minimal timezone helpers built on Intl (no dependencies). */

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(date)) p[part.type] = part.value;
  return {
    year: +p.year,
    month: +p.month,
    day: +p.day,
    hour: +p.hour % 24,
    minute: +p.minute,
    weekday: WD[p.weekday],
  };
}

/** Offset (minutes) of `timeZone` from UTC at instant `date`. */
export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const z = zonedParts(date, timeZone);
  const asUtc = Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

/** Convert a wall-clock time in `timeZone` to a UTC Date. */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const off1 = tzOffsetMinutes(guess, timeZone);
  const t1 = new Date(guess.getTime() - off1 * 60000);
  const off2 = tzOffsetMinutes(t1, timeZone);
  return off1 === off2 ? t1 : new Date(guess.getTime() - off2 * 60000);
}

export function hhmmToMinutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Is local time inside [start, end) where the range may wrap midnight (e.g. 21:00-09:00)? */
export function inLocalRange(date: Date, timeZone: string, start: string, end: string): boolean {
  const z = zonedParts(date, timeZone);
  const cur = z.hour * 60 + z.minute;
  const s = hhmmToMinutes(start);
  const e = hhmmToMinutes(end);
  return s <= e ? cur >= s && cur < e : cur >= s || cur < e;
}

/** Customer messages between 20:00 and 09:00 local time count as "night / after hours". */
export function isNight(date: Date, timeZone: string) {
  return inLocalRange(date, timeZone, "20:00", "09:00");
}

export function formatLocal(date: Date, timeZone: string, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function localDateKey(date: Date, timeZone: string): string {
  const z = zonedParts(date, timeZone);
  return `${z.year}-${String(z.month).padStart(2, "0")}-${String(z.day).padStart(2, "0")}`;
}
