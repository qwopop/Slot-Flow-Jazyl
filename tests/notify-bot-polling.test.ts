import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSql, sql } from "@/server/db";
import { notifyBotUsername, pollNotifyBotOnce } from "@/server/notify-bot";
import { makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.NOTIFY_BOT_TOKEN;
  delete process.env.NOTIFY_BOT_USERNAME;
});

describe("notification bot on localhost (polling, token only)", () => {
  it("finds its own @username from the token and links a chat from /start CODE", async () => {
    process.env.NOTIFY_BOT_TOKEN = "111:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi";
    const { project } = await makeProject();
    const [{ notify_code }] = await sql`SELECT notify_code FROM projects WHERE id = ${project.id}`;
    const sent: { method: string; body: Record<string, unknown> }[] = [];
    let served = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = String(url).split("/").pop()!;
        const body = JSON.parse(String(init?.body ?? "{}"));
        sent.push({ method, body });
        if (method === "getMe") return new Response(JSON.stringify({ ok: true, result: { id: 1, username: "slotflow_alerts_bot", first_name: "x" } }));
        if (method === "getUpdates") {
          const result = served ? [] : [{ update_id: 7, message: { chat: { id: 4242, type: "private", first_name: "Owner" }, text: `/start ${notify_code}`, from: { language_code: "ru" } } }];
          served = true;
          return new Response(JSON.stringify({ ok: true, result }));
        }
        return new Response(JSON.stringify({ ok: true, result: true }));
      }),
    );
    expect(await notifyBotUsername()).toBe("slotflow_alerts_bot");
    expect(await pollNotifyBotOnce()).toBe(1);
    const dests = await sql`SELECT chat_id, title FROM notification_destinations WHERE project_id = ${project.id}`;
    expect(dests).toEqual([{ chat_id: "4242", title: "Owner" }]);
    expect(sent.some((c) => c.method === "sendMessage" && c.body.chat_id === "4242")).toBe(true);
    expect(sent.some((c) => c.method === "deleteWebhook")).toBe(true);
    expect(await pollNotifyBotOnce()).toBe(0); // offset moved on, nothing repeated
    expect(sent.filter((c) => c.method === "getUpdates").map((c) => c.body.offset)).toEqual([undefined, 8]);
  });

  it("does nothing without a token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no network expected"); }));
    expect(await pollNotifyBotOnce()).toBe(0);
    expect(await notifyBotUsername()).toBe("");
  });
});
