import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { createBooking, freeSlots } from "@/server/engine/booking";
import { buildContext } from "@/server/engine/context";
import { testChatSend } from "@/server/engine/testchat";
import { runTool, toolDefinitions } from "@/server/engine/tools";
import { getProject, type Project } from "@/server/projects";
import { zonedParts } from "@/server/time";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

/** "YYYY-MM-DD" of a Monday-Friday at least two days from now (the test project works 09:00-18:00 on weekdays). */
function nextWeekday() {
  let d = new Date(Date.now() + 2 * 86400_000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400_000);
  return d.toISOString().slice(0, 10);
}

afterAll(closeSql);
beforeEach(resetDb);

/** A project and a test-chat conversation to run tools in. */
async function setup(booking: boolean) {
  const { project } = await makeProject({ booking });
  const p = (await getProject(project.id))!;
  await testChatSend(p, "s1", "Hello");
  const [conv] = await sql`SELECT id, customer_id FROM conversations WHERE project_id = ${p.id}`;
  return { p, ctx: { project: p, conversationId: conv.id as string, customerId: conv.customer_id as string, isTest: true } };
}

async function systemPrompt(p: Project, conversationId: string) {
  const c = await buildContext(p, conversationId, { mode: "reply", language: "en", query: "" });
  return c.messages[0].content as string;
}

describe("bot bookings when online booking is on", () => {
  // The bot was told to call save_lead whenever a customer wanted "to book", so a request like
  // "3 espressos tomorrow at 10:30" became a lead and never reached the bookings table.
  it("tells the model to book with create_booking, not with save_lead", async () => {
    const { p, ctx } = await setup(true);
    const prompt = await systemPrompt(p, ctx.conversationId);
    expect(prompt).toContain("# BOOKING");
    expect(prompt).toMatch(/MUST record it with create_booking/);
    expect(prompt).not.toMatch(/asks to be called back \/ to book, call save_lead/);
    // Booking rules come after the owner instruction and override it, so an instruction such as the default
    // "at night collect the request and say a manager will confirm" no longer turns bookings into leads.
    expect(prompt.indexOf("# BOOKING")).toBeGreaterThan(prompt.indexOf("# OWNER INSTRUCTION"));
    expect(prompt).toMatch(/override the owner instruction/);
    expect(prompt).toMatch(/Online booking works 24\/7/);
    const tools = toolDefinitions(p, []);
    expect(tools.find((t) => t.name === "save_lead")!.description).toMatch(/does NOT book/);
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["get_free_slots", "create_booking"]));
  });

  it("keeps the lead rules and no booking tools when online booking is off", async () => {
    const { p, ctx } = await setup(false);
    expect(await systemPrompt(p, ctx.conversationId)).not.toContain("# BOOKING");
    expect(toolDefinitions(p, []).map((t) => t.name)).not.toContain("create_booking");
  });

  it("books a time off the slot grid, like 10:30 with 60-minute slots", async () => {
    const { p, ctx } = await setup(true);
    const day = nextWeekday();
    const r = (await runTool(ctx, "create_booking", { starts_at_local: `${day}T10:30`, customer_name: "Dana", phone: "87001234567" }, [])) as { ok: boolean };
    expect(r.ok).toBe(true);
    const [row] = await sql`SELECT customer_name, phone, conversation_id, starts_at, ends_at FROM bookings WHERE project_id = ${p.id}`;
    expect(row).toMatchObject({ customer_name: "Dana", phone: "87001234567", conversation_id: ctx.conversationId });
    expect(zonedParts(new Date(row.starts_at), "Asia/Almaty")).toMatchObject({ hour: 10, minute: 30 });
    expect(new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime()).toBe(60 * 60000);
    // The 10:00 and 11:00 slots overlap 10:30-11:30, so they are no longer offered.
    const left = (await freeSlots(p, { days: 14, limit: 500 })).map((s) => s.local);
    expect(left).not.toContain(`${day} 10:00`);
    expect(left).not.toContain(`${day} 11:00`);
    expect(left).toContain(`${day} 09:00`);
  });

  it("refuses a taken or after-hours time and offers the nearest free times instead", async () => {
    const { p, ctx } = await setup(true);
    const day = nextWeekday();
    expect(((await runTool(ctx, "create_booking", { starts_at_local: `${day}T10:30` }, [])) as { ok: boolean }).ok).toBe(true);
    for (const wanted of [`${day}T11:00`, `${day}T17:30`, `${day}T20:00`]) {
      const r = (await runTool(ctx, "create_booking", { starts_at_local: wanted }, [])) as { ok: boolean; error: string; nearest_free: { starts_at_local: string }[] };
      expect(r.ok).toBe(false);
      expect(r.error).toBe("slot_not_available");
      const times = r.nearest_free.map((s) => s.starts_at_local);
      expect(times.length).toBeGreaterThan(1);
      expect([...times].sort()).toEqual(times);
      expect(times).not.toContain(`${day}T11:00`);
    }
    expect(await sql`SELECT 1 FROM bookings WHERE project_id = ${p.id}`).toHaveLength(1);
  });

  it("books 10:30 end to end through the test chat", async () => {
    const { p } = await setup(true);
    const day = nextWeekday();
    const r = await testChatSend(p, "s2", `${day} 10:30 please, my name is Dana`);
    expect((r as { text: string }).text).toMatch(/You are booked/);
    const rows = await sql`SELECT customer_name, starts_at FROM bookings WHERE project_id = ${p.id}`;
    expect(rows).toHaveLength(1);
    expect(zonedParts(new Date(rows[0].starts_at), "Asia/Almaty")).toMatchObject({ hour: 10, minute: 30 });
  });

  it("books a real customer on a messenger channel, through the webhook and the worker, not only in the test chat", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject({ booking: true });
    const day = nextWeekday();
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555, `${day} 10:30 please, my name is Dana`));
    await drain();
    expect(sent.at(-1)?.text).toMatch(/You are booked/);
    const rows = await sql`SELECT b.customer_name, b.starts_at, c.channel, cv.is_test FROM bookings b
      JOIN customers c ON c.id = b.customer_id JOIN conversations cv ON cv.id = b.conversation_id WHERE b.project_id = ${project.id}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ customer_name: "Dana", channel: "telegram", is_test: false });
    expect(zonedParts(new Date(rows[0].starts_at), "Asia/Almaty")).toMatchObject({ hour: 10, minute: 30 });
    // The reply the customer got was built with the booking rules and the booking tools.
    const [m] = await sql`SELECT trace FROM messages WHERE project_id = ${project.id} AND direction = 'out' ORDER BY created_at DESC LIMIT 1`;
    expect(m.trace.promptParts.map((x: { name: string }) => x.name)).toContain("booking_rules");
    expect(m.trace.toolCalls.map((x: { name: string }) => x.name)).toContain("create_booking");
    expect(await sql`SELECT 1 FROM notifications WHERE project_id = ${project.id} AND kind = 'booking'`).toHaveLength(1);
  });

  it("does not book a time that has already passed", async () => {
    const { p } = await setup(true);
    // A weekday 10:00 a few days ago: inside working hours, so only the "already passed" check can refuse it.
    let d = new Date(Date.now() - 2 * 86400_000);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400_000);
    const past = d.toISOString().slice(0, 10) + "T10:00";
    expect(await createBooking(p, { startsLocal: past })).toEqual({ ok: false, error: "slot_not_available" });
  });
});
