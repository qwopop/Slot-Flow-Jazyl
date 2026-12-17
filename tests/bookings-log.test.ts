import JSZip from "jszip";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dispatchAdmin } from "@/server/admin-api";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { closeSql, sql } from "@/server/db";
import { describeBooking, freeSlots } from "@/server/engine/booking";
import { getProject } from "@/server/projects";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

async function admin(p: NonNullable<Awaited<ReturnType<typeof getProject>>>, method: string, path: string, body?: unknown) {
  const req = new Request(`http://x/api/admin/${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return dispatchAdmin(req, p, new URL(req.url).pathname.slice("/api/admin/".length).split("/"));
}

/** A customer books through the Telegram channel; returns the project and the stored booking. */
async function bookViaTelegram() {
  captureTelegram();
  const { project, channel } = await makeProject({ booking: true });
  await sql`INSERT INTO webhooks (project_id, url, secret) VALUES (${project.id}, 'https://example.com/hook', 's3cret')`;
  const p = (await getProject(project.id))!;
  await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555001, "I want to book an appointment"));
  await drain();
  await sql`UPDATE customers SET username = 'aigerim_k' WHERE project_id = ${project.id}`;
  const slots = await freeSlots(p, { days: 3, limit: 1 });
  await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555001, `${slots[0].local} please, my name is Dana, phone +7 701 000 00 00`));
  await drain();
  const [booking] = await sql`SELECT * FROM bookings WHERE project_id = ${project.id}`;
  return { p, booking };
}

describe("owner booking notification and bookings table", () => {
  it("notifies the owner with client, service, weekday, date, time and channel", async () => {
    const { p, booking } = await bookViaTelegram();
    expect(booking).toBeTruthy();
    const when = describeBooking(booking, p.timezone, p.ui_language);
    const [n] = await sql`SELECT text FROM notifications WHERE project_id = ${p.id} AND kind = 'booking'`;
    expect(n.text).toContain("Новая запись");
    expect(n.text).toContain("Dana");
    expect(n.text).toContain(when.weekday);
    expect(n.text).toContain(when.date);
    expect(n.text).toContain(`${when.time}–${when.end}`);
    expect(n.text).toContain("Telegram @aigerim_k");
    expect(n.text).not.toMatch(/\{\w+\}/); // no unfilled placeholder
  });

  it("sends the same details to the booking.created webhook", async () => {
    const { p, booking } = await bookViaTelegram();
    const when = describeBooking(booking, p.timezone, p.ui_language);
    const [job] = await sql`SELECT payload FROM jobs WHERE type = 'webhook.deliver' AND payload->>'event' = 'booking.created'`;
    expect(job.payload.data).toMatchObject({ customer_name: "Dana", date: when.isoDate, weekday: when.weekday, time: when.time, end_time: when.end, channel: "telegram", username: "aigerim_k" });
  });

  it("lists bookings in the log with the customer's channel and supports cancelling", async () => {
    const { p, booking } = await bookViaTelegram();
    const res = await admin(p, "GET", "bookings/log");
    const data = await res.json();
    expect(data.timezone).toBe(p.timezone);
    expect(data.bookings).toHaveLength(1);
    expect(data.bookings[0]).toMatchObject({ id: booking.id, customer_name: "Dana", channel: "telegram", username: "aigerim_k", status: "confirmed" });
    await admin(p, "PATCH", `bookings/${booking.id}`, { status: "cancelled" });
    const after = await (await admin(p, "GET", "bookings/log")).json();
    expect(after.bookings[0].status).toBe("cancelled");
  });

  it("paginates booking history with a stable cursor and rejects invalid cursors", async () => {
    const { p } = await bookViaTelegram();
    const base = new Date("2026-01-01T10:00:00.000Z");
    await sql`INSERT INTO bookings (project_id, customer_name, starts_at, ends_at) VALUES
      (${p.id}, 'Page A', ${base}, ${new Date(base.getTime() + 1800000)}),
      (${p.id}, 'Page B', ${base}, ${new Date(base.getTime() + 1800000)}),
      (${p.id}, 'Page C', ${new Date(base.getTime() - 3600000)}, ${new Date(base.getTime() - 1800000)})`;
    const first = await (await admin(p, "GET", "bookings/log?limit=2")).json();
    expect(first.bookings).toHaveLength(2);
    expect(first.next_cursor).toBeTruthy();
    const second = await (await admin(p, "GET", `bookings/log?limit=2&cursor=${encodeURIComponent(first.next_cursor)}`)).json();
    expect(second.bookings).toHaveLength(2);
    expect(second.next_cursor).toBeNull();
    const allBookings = [...first.bookings, ...second.bookings] as { id: string; starts_at: string }[];
    expect(new Set(allBookings.map((b) => b.id)).size).toBe(4);
    for (let i = 1; i < allBookings.length; i++) {
      const previous = allBookings[i - 1];
      const current = allBookings[i];
      const previousTime = new Date(previous.starts_at).getTime();
      const currentTime = new Date(current.starts_at).getTime();
      expect(previousTime).toBeGreaterThanOrEqual(currentTime);
      if (previousTime === currentTime) expect(previous.id.localeCompare(current.id)).toBeGreaterThan(0);
    }
    const invalid = await admin(p, "GET", "bookings/log?cursor=not-a-cursor");
    expect(invalid.status).toBe(400);
    const badLimit = await admin(p, "GET", "bookings/log?limit=2001");
    expect(badLimit.status).toBe(400);
  });

  it("exports a formatted Excel file (localized headers, real dates, words for status, no formulas)", async () => {
    const { p, booking } = await bookViaTelegram();
    await sql`INSERT INTO bookings (project_id, service, customer_name, phone, starts_at, ends_at) VALUES (${p.id}, 'Cleaning', '=HYPERLINK("http://evil")', '+7 701 111 22 33', ${new Date(new Date(booking.starts_at).getTime() + 86400000)}, ${new Date(new Date(booking.ends_at).getTime() + 86400000)})`;
    const res = (await admin(p, "GET", "bookings/export")) as Response;
    expect(res.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(res.headers.get("content-disposition")).toContain("bookings.xlsx");
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    for (const h of ["Дата", "День недели", "Начало", "Конец", "Минут", "Клиент", "Телефон", "Услуга", "Статус", "Канал", "Создана"]) expect(sheet).toContain(`>${h}<`);
    const when = describeBooking(booking, p.timezone, p.ui_language);
    expect(sheet).toContain(`>${when.weekday}<`);
    expect(sheet).toContain(`>${when.time}<`);
    expect(sheet).toContain(`<v>${when.duration}</v>`); // minutes are a real number
    expect(sheet).toContain(">Подтверждена<");
    expect(sheet).toContain(">Telegram @aigerim_k<");
    expect(sheet).toContain("=HYPERLINK(&quot;http://evil&quot;)"); // plain text, never a formula
    expect(sheet).not.toMatch(/<f>/);
    expect(sheet).toContain(">+7 701 111 22 33<");
    expect(sheet.match(/<row /g)).toHaveLength(3); // header + 2 bookings
  });
});
