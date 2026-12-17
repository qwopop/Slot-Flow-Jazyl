import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { createBooking, freeSlots } from "@/server/engine/booking";
import { buildContext } from "@/server/engine/context";
import { testChatSend } from "@/server/engine/testchat";
import { runTool, toolDefinitions } from "@/server/engine/tools";
import { getProject, type Project } from "@/server/projects";
import { makeProject, resetDb } from "./helpers";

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
    const tools = toolDefinitions(p, []);
    expect(tools.find((t) => t.name === "save_lead")!.description).toMatch(/does NOT book/);
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["get_free_slots", "create_booking"]));
  });

  it("keeps the lead rules and no booking tools when online booking is off", async () => {
    const { p, ctx } = await setup(false);
    expect(await systemPrompt(p, ctx.conversationId)).not.toContain("# BOOKING");
    expect(toolDefinitions(p, []).map((t) => t.name)).not.toContain("create_booking");
  });

  it("offers the nearest free times when the asked time is not a slot, then books the one picked", async () => {
    const { p, ctx } = await setup(true);
    const [first] = await freeSlots(p, { days: 7, limit: 1 });
    const offGrid = first.local.replace(" ", "T").replace(/:00$/, ":30"); // e.g. 10:30 on a 60-minute grid
    const r = (await runTool(ctx, "create_booking", { starts_at_local: offGrid, customer_name: "Dana", phone: "87001234567" }, [])) as {
      ok: boolean;
      error: string;
      nearest_free: { starts_at_local: string }[];
    };
    expect(r.ok).toBe(false);
    expect(r.error).toBe("slot_not_available");
    const times = r.nearest_free.map((s) => s.starts_at_local);
    expect(times).toContain(first.local.replace(" ", "T"));
    expect(times.length).toBeGreaterThan(1);
    expect([...times].sort()).toEqual(times);
    expect(await sql`SELECT 1 FROM bookings WHERE project_id = ${p.id}`).toHaveLength(0);

    const ok = (await runTool(ctx, "create_booking", { starts_at_local: times[0], customer_name: "Dana", phone: "87001234567" }, [])) as { ok: boolean };
    expect(ok.ok).toBe(true);
    const rows = await sql`SELECT customer_name, phone, conversation_id FROM bookings WHERE project_id = ${p.id}`;
    expect(rows).toEqual([{ customer_name: "Dana", phone: "87001234567", conversation_id: ctx.conversationId }]);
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
