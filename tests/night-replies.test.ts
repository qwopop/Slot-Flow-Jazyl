import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql, closeSql } from "@/server/db";
import { projectAnalytics } from "@/server/engine/analytics";
import { getProject } from "@/server/projects";
import { en } from "@/i18n/dictionaries/en";
import { kk } from "@/i18n/dictionaries/kk";
import { ru } from "@/i18n/dictionaries/ru";
import { makeProject, resetDb } from "./helpers";

afterAll(closeSql);

let seq = 0;

/** A conversation with messages at fixed Asia/Almaty wall-clock times (calendar date `daysAgo` days back). */
async function conv(projectId: string, msgs: { daysAgo: number; at: string; dir: "in" | "out"; sender?: string; followup?: boolean }[], isTest = false) {
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${`night${++seq}`}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${isTest}) RETURNING id`;
  for (const m of msgs) {
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, is_followup, content, created_at)
      VALUES (${projectId}, ${cv.id}, ${m.dir}, ${m.sender ?? (m.dir === "in" ? "customer" : "bot")}, ${!!m.followup}, 'x',
        (((now() AT TIME ZONE 'Asia/Almaty')::date - ${m.daysAgo}::int) + ${m.at}::time) AT TIME ZONE 'Asia/Almaty')`;
  }
  return cv.id as string;
}

async function load(projectId: string) {
  const p = await getProject(projectId);
  return projectAnalytics(p!, 7);
}

describe("night conversations answered by the bot (#270)", () => {
  beforeEach(resetDb);

  it("counts night conversations, answered ones and the share (AC1-AC9)", async () => {
    const { project } = await makeProject();
    const id = project.id;
    // A: night inbound 23:00, bot reply 23:01 -> answered
    await conv(id, [{ daysAgo: 3, at: "23:00", dir: "in" }, { daysAgo: 3, at: "23:01", dir: "out" }]);
    // B: night inbound 02:00, no reply
    await conv(id, [{ daysAgo: 2, at: "02:00", dir: "in" }]);
    // C: night inbound, only a follow-up
    await conv(id, [{ daysAgo: 3, at: "21:00", dir: "in" }, { daysAgo: 3, at: "21:30", dir: "out", followup: true }]);
    // D: night inbound, only an owner reply
    await conv(id, [{ daysAgo: 3, at: "22:00", dir: "in" }, { daysAgo: 3, at: "22:05", dir: "out", sender: "owner" }]);
    // E: day inbound only, with a bot reply -> not a night conversation
    await conv(id, [{ daysAgo: 2, at: "12:00", dir: "in" }, { daysAgo: 2, at: "12:01", dir: "out" }]);
    // F: outside the 7-day window
    await conv(id, [{ daysAgo: 10, at: "23:00", dir: "in" }, { daysAgo: 10, at: "23:01", dir: "out" }]);
    // G: bot reply before the night inbound only
    await conv(id, [{ daysAgo: 3, at: "20:30", dir: "out" }, { daysAgo: 3, at: "21:00", dir: "in" }]);
    // test chat, answered at night -> excluded
    await conv(id, [{ daysAgo: 2, at: "23:00", dir: "in" }, { daysAgo: 2, at: "23:01", dir: "out" }], true);

    const before = await load(id);
    // Tenancy: another project's answered night conversations change nothing.
    const { project: other } = await makeProject();
    await conv(other.id, [{ daysAgo: 2, at: "23:00", dir: "in" }, { daysAgo: 2, at: "23:01", dir: "out" }]);
    await conv(other.id, [{ daysAgo: 3, at: "01:00", dir: "in" }, { daysAgo: 3, at: "01:02", dir: "out" }]);
    const r = await load(id);

    expect(r.nightReplies).toEqual({ conversations: 5, answered: 1, share: 20 });
    expect(before.nightReplies).toEqual(r.nightReplies);
    expect(r.totals).toEqual(before.totals);
    expect(r.totals).not.toHaveProperty("nightReplies");
    expect(Object.keys(r.totals).sort()).toEqual(
      ["avgResponseSeconds", "bookings", "bot", "botMedianResponseSeconds", "botP90ResponseSeconds", "conversations", "cost", "followups", "handoffs", "incoming", "leads", "medianResponseSeconds", "night"],
    );
    // Night inbound messages: A, B, C, D, G = 5 (the night message figure is unchanged).
    expect(r.totals).toMatchObject({ night: 5 });

    const o = await load(other.id);
    expect(o.nightReplies).toEqual({ conversations: 2, answered: 2, share: 100 });
  });

  it("returns zero conversations and a null share without night inbounds (AC8)", async () => {
    const { project } = await makeProject();
    await conv(project.id, [{ daysAgo: 2, at: "12:00", dir: "in" }, { daysAgo: 2, at: "12:01", dir: "out" }]);
    expect((await load(project.id)).nightReplies).toEqual({ conversations: 0, answered: 0, share: null });
  });

  it("has the nightAnswered string with all placeholders in en, kk and ru (AC11)", () => {
    for (const d of [en, kk, ru]) {
      const s = d.dash.analytics.nightAnswered;
      for (const ph of ["{answered}", "{total}", "{share}"]) expect(s).toContain(ph);
    }
  });
});
