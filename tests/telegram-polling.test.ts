import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql, closeSql } from "@/server/db";
import { pollTelegramOnce } from "@/server/channels/telegram-service";
import { env } from "@/server/env";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);

describe("Telegram polling mode (works on localhost, no public URL)", () => {
  beforeEach(resetDb);
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_MODE;
    delete process.env.APP_URL;
  });

  it("picks polling for localhost and webhook for a public https address", () => {
    process.env.APP_URL = "http://localhost:3000";
    expect(env.telegramMode).toBe("polling");
    process.env.APP_URL = "https://example.kz";
    expect(env.telegramMode).toBe("webhook");
    process.env.TELEGRAM_MODE = "polling";
    expect(env.telegramMode).toBe("polling");
  });

  it("fetches updates, answers them, and moves the offset forward", async () => {
    const sent = captureTelegram();
    const { channel } = await makeProject({ prices: [["Профессиональная чистка зубов", "25 000 ₸"]] });
    const u = tgUpdate(555001, "Сколько стоит чистка зубов?");
    const offsets: (number | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (String(url).endsWith("/getUpdates")) {
          offsets.push(body.offset);
          const result = offsets.length === 1 ? [u] : [];
          return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }),
    );
    expect(await pollTelegramOnce()).toBe(1);
    await drain();
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("25 000 ₸");
    expect(await pollTelegramOnce()).toBe(0);
    expect(offsets[1]).toBe(u.update_id + 1);
    const [ch] = await sql`SELECT last_error FROM channels WHERE id = ${channel.id}`;
    expect(ch.last_error).toBeNull();
  });

  it("records a Telegram error on the channel instead of crashing", async () => {
    const { channel } = await makeProject();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, error_code: 409, description: "Conflict: webhook is active" }), { status: 409 })));
    expect(await pollTelegramOnce()).toBe(0);
    const [ch] = await sql`SELECT last_error FROM channels WHERE id = ${channel.id}`;
    expect(ch.last_error).toContain("Conflict");
  });
});
