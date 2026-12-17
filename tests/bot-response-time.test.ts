import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql, closeSql } from "@/server/db";
import { projectAnalytics } from "@/server/engine/analytics";
import { getProject } from "@/server/projects";
import { makeProject, resetDb } from "./helpers";

afterAll(closeSql);

let seq = 0;

type Msg = { ago: number; dir: "in" | "out"; sender?: string; followup?: boolean };

/** A conversation whose messages were sent `ago` seconds before now. */
async function conv(projectId: string, msgs: Msg[], isTest = false) {
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${`resp${++seq}`}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${isTest}) RETURNING id`;
  for (const m of msgs) {
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, is_followup, content, created_at)
      VALUES (${projectId}, ${cv.id}, ${m.dir}, ${m.sender ?? (m.dir === "in" ? "customer" : "bot")}, ${!!m.followup}, 'x',
        now() - make_interval(secs => ${m.ago}))`;
  }
}

/** A customer message `ago` seconds back, answered by the bot `gap` seconds later. */
const answered = (ago: number, gap: number): Msg[] => [{ ago, dir: "in" }, { ago: ago - gap, dir: "out" }];

async function totals(projectId: string) {
  const p = await getProject(projectId);
  return (await projectAnalytics(p!, 7)).totals;
}

const DAY = 86400;

describe("bot-only median and p90 response time (#280)", () => {
  beforeEach(resetDb);

  it("interpolates the median and p90 like percentile_cont: 60 s and 300 s give 180 s and 276 s", async () => {
    const { project } = await makeProject();
    await conv(project.id, answered(DAY, 60));
    await conv(project.id, answered(2 * DAY, 300));
    const t = await totals(project.id);
    expect(t.botMedianResponseSeconds).toBe(180);
    expect(t.botP90ResponseSeconds).toBe(276);
  });

  it("ignores test chats, owner replies, follow-ups, late replies and messages before the period", async () => {
    const { project } = await makeProject();
    const id = project.id;
    await conv(id, answered(DAY, 60));
    await conv(id, answered(2 * DAY, 300));
    // Test chat: excluded.
    await conv(id, answered(DAY, 5), true);
    // Owner answered first; the bot's later reply is not the next outbound message.
    await conv(id, [{ ago: DAY, dir: "in" }, { ago: DAY - 10, dir: "out", sender: "owner" }, { ago: DAY - 20, dir: "out" }]);
    // Only a follow-up came back.
    await conv(id, [{ ago: DAY, dir: "in" }, { ago: DAY - 30, dir: "out", followup: true }]);
    // Bot replied after more than 24 hours (the owner likely answered in the native app).
    await conv(id, answered(3 * DAY, DAY + 60));
    // Customer message before the 7-day period.
    await conv(id, answered(10 * DAY, 5));
    // Never answered.
    await conv(id, [{ ago: DAY, dir: "in" }]);

    const t = await totals(id);
    expect(t.botMedianResponseSeconds).toBe(180);
    expect(t.botP90ResponseSeconds).toBe(276);
  });

  it("keeps the existing any-sender median unchanged", async () => {
    const { project } = await makeProject();
    await conv(project.id, [{ ago: DAY, dir: "in" }, { ago: DAY - 10, dir: "out", sender: "owner" }]);
    const t = await totals(project.id);
    expect(t.medianResponseSeconds).toBe(10);
    expect(t.botMedianResponseSeconds).toBeNull();
  });

  it("returns null for both figures when there is no data", async () => {
    const { project } = await makeProject();
    const t = await totals(project.id);
    expect(t.botMedianResponseSeconds).toBeNull();
    expect(t.botP90ResponseSeconds).toBeNull();
  });

  it("does not count another project's replies", async () => {
    const { project } = await makeProject();
    const { project: other } = await makeProject();
    await conv(other.id, answered(DAY, 60));
    const t = await totals(project.id);
    expect(t.botP90ResponseSeconds).toBeNull();
  });
});
