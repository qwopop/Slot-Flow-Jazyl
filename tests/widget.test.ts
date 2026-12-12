import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSql, sql } from "@/server/db";
import { disableWebChannel, enableWebChannel, saveWebConfig, widgetMessages, widgetPublicConfig, widgetSend } from "@/server/channels/web";
import { HttpError } from "@/server/http";
import { dispatchAdmin } from "@/server/admin-api";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);

const A = "visitor-session-aaaaaaaaaa";
const B = "visitor-session-bbbbbbbbbb";

describe("website chat widget", () => {
  beforeEach(resetDb);

  it("lets a visitor chat with the AI, with reply, lead and per-visitor privacy", async () => {
    const { project } = await makeProject({ prices: [["Стрижка", "5 000 ₸"]] });
    const ch = await enableWebChannel(project.id);
    expect(ch.public_key.length).toBeGreaterThan(10);
    // Enabling twice keeps the same key
    expect((await enableWebChannel(project.id)).public_key).toBe(ch.public_key);

    const cfg = await widgetPublicConfig(ch.public_key);
    expect(cfg.title).toBe("Smile Dental");
    expect(cfg.color).toBe("#0f7b63");

    // Visitor A asks a price
    const sent = await widgetSend(ch.public_key, "1.1.1.1", { session: A, text: "Сколько стоит стрижка?" });
    expect(sent.status).toBe("queued");
    let r = await widgetMessages(ch.public_key, "1.1.1.1", A);
    expect(r.messages.map((m) => m.role)).toEqual(["visitor"]);
    expect(r.waiting).toBe(true); // reply not generated yet

    await drain();
    r = await widgetMessages(ch.public_key, "1.1.1.1", A);
    expect(r.messages.map((m) => m.role)).toEqual(["visitor", "agent"]);
    expect(r.messages[1].text).toContain("5 000 ₸");
    expect(r.waiting).toBe(false);

    // Only messages after the cursor
    const cursor = r.messages[1].at;
    expect((await widgetMessages(ch.public_key, "1.1.1.1", A, cursor)).messages.filter((m) => m.at > cursor)).toHaveLength(0);

    // Phone number -> lead in the dashboard data
    await widgetSend(ch.public_key, "1.1.1.1", { session: A, text: "Айдар +7 701 234 56 78" });
    await drain();
    const leads = await sql`SELECT phone, name FROM leads WHERE project_id = ${project.id}`;
    expect(leads).toHaveLength(1);
    expect(leads[0].phone).toBe("+77012345678");

    // Visitor B sees nothing of A's conversation
    expect((await widgetMessages(ch.public_key, "2.2.2.2", B)).messages).toHaveLength(0);

    // The conversation is a normal one on the "web" channel
    const [conv] = await sql`SELECT channel, is_test FROM conversations WHERE project_id = ${project.id}`;
    expect(conv).toMatchObject({ channel: "web", is_test: false });
  });

  it("applies appearance settings, rejects unknown keys and stops working once removed", async () => {
    const { project } = await makeProject();
    const ch = await enableWebChannel(project.id);
    await saveWebConfig(project.id, { title: "Ask us", color: "#112233", greeting: "Hello!", position: "left" });
    expect(await widgetPublicConfig(ch.public_key)).toMatchObject({ title: "Ask us", color: "#112233", greeting: "Hello!", position: "left" });

    await expect(widgetPublicConfig("does-not-exist-123")).rejects.toBeInstanceOf(HttpError);
    await expect(widgetSend("does-not-exist-123", "1.1.1.1", { session: A, text: "hi" })).rejects.toMatchObject({ status: 404 });

    await disableWebChannel(project.id);
    await expect(widgetPublicConfig(ch.public_key)).rejects.toMatchObject({ status: 404 });
  });

  // The limit is 40 per fixed 60-second window aligned to the wall clock. The clock is frozen so the whole loop falls in one window
  // (it used to fail now and then when a minute boundary fell inside the loop, #118).
  async function sendMany(count: number, crossWindowAt?: number) {
    const { project } = await makeProject();
    const ch = await enableWebChannel(project.id);
    let blocked = 0;
    for (let i = 0; i < count; i++) {
      if (i === crossWindowAt) vi.setSystemTime(new Date("2026-01-01T00:01:05Z"));
      try {
        await widgetSend(ch.public_key, "9.9.9.9", { session: `spam-session-${String(i).padStart(10, "0")}`, text: "hi" });
      } catch (e) {
        if ((e as HttpError).status === 429) blocked++;
      }
    }
    return blocked;
  }

  describe("rate limit window", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:10Z") });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("rate-limits one address", async () => {
      expect(await sendMany(45)).toBe(5);
    });

    it("starts a new count when the window changes (fixed windows, by design)", async () => {
      expect(await sendMany(45, 25)).toBe(0);
    });
  });

  it("keeps a human takeover: no AI reply while the owner handles the chat", async () => {
    const { project } = await makeProject({ prices: [["Стрижка", "5 000 ₸"]] });
    const ch = await enableWebChannel(project.id);
    await widgetSend(ch.public_key, "1.1.1.1", { session: A, text: "Здравствуйте" });
    await drain();
    await sql`UPDATE conversations SET mode = 'human' WHERE project_id = ${project.id}`;
    await widgetSend(ch.public_key, "1.1.1.1", { session: A, text: "Сколько стоит стрижка?" });
    await drain();
    const r = await widgetMessages(ch.public_key, "1.1.1.1", A);
    expect(r.messages.filter((m) => m.role === "agent")).toHaveLength(1); // only the first greeting reply
    expect(r.waiting).toBe(false); // not "typing": a human owns the chat
  });

  it("dashboard API: reports 'not enabled' cleanly, then returns the embed snippet", async () => {
    const { project } = await makeProject();
    const call = async (method: string, body?: unknown) => {
      const req = new Request("http://localhost/api/admin/channels/web", { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });
      const res = await dispatchAdmin(req, project, ["channels", "web"]);
      return res.json();
    };
    expect(await call("GET")).toEqual({ enabled: false });
    const on = await call("POST");
    expect(on.enabled).toBe(true);
    expect(on.snippet).toContain(`data-key="${on.public_key}"`);
    expect(on.snippet).toContain("/widget.js");
    const saved = await call("PUT", { title: "Hi", color: "#ff0000" });
    expect(saved.config).toMatchObject({ title: "Hi", color: "#ff0000" });
    await call("DELETE");
    expect(await call("GET")).toEqual({ enabled: false });
  });
});
