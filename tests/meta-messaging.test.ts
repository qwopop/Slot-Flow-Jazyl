import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { encrypt, hmacSha256 } from "@/server/crypto";
import { closeSql, sql } from "@/server/db";
import {
  connectMeta,
  handleMetaWebhook,
  instagramAdapter,
  messengerAdapter,
  metaInfo,
  normalizeMetaEvent,
  verifyMetaWebhook,
  type MetaKind,
} from "@/server/channels/meta-messaging";
import { setWhatsappFetch, handleWhatsappWebhook } from "@/server/channels/whatsapp";
import type { ChannelRow } from "@/server/channels/types";
import { scheduleFollowups } from "@/server/engine/followups";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setWhatsappFetch(null));

const ACCOUNT = "104455667788991";
const CUSTOMER = "5566778899001122";
const SECRET = "fedcba9876543210fedcba9876543210";
const TOKEN = "EAAB" + "y".repeat(40);

interface Call {
  url: string;
  body: Record<string, unknown> | null;
  auth: string | null;
}

function fakeGraph(opts: { sendError?: { code: number; error_subcode?: number; message: string }; badToken?: boolean; noProfile?: boolean } = {}) {
  const calls: Call[] = [];
  setWhatsappFetch(async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null, auth: headers.get("authorization") });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (opts.badToken) return json(401, { error: { message: "Invalid OAuth access token.", code: 190 } });
    if (url.endsWith("/messages")) {
      const b = JSON.parse(String(init?.body));
      if (opts.sendError && b.message) return json(400, { error: opts.sendError });
      return json(200, { recipient_id: CUSTOMER, message_id: `m_out${calls.length}` });
    }
    if (url.includes(`/${CUSTOMER}?`)) return opts.noProfile ? json(400, { error: { message: "no permission", code: 10 } }) : json(200, { name: "Арман Муратов", username: "arman_m" });
    if (new URL(url).hostname === "scontent.xx.fbcdn.net") return new Response(Buffer.from("IMG"), { status: 200 });
    return json(200, { name: "Barbershop Page", username: "barber_astana" });
  });
  return calls;
}

async function channel(projectId: string, kind: MetaKind) {
  const [c] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, webhook_secret)
    VALUES (${projectId}, ${kind}, ${encrypt(JSON.stringify({ token: TOKEN, appSecret: SECRET }))}, ${ACCOUNT}, 'acc', 'verify-me') RETURNING *`;
  return c as unknown as ChannelRow;
}

const sign = (raw: string) => `sha256=${hmacSha256(SECRET, raw)}`;
function body(kind: MetaKind, messaging: unknown[], opts: { entryId?: string; object?: string } = {}) {
  return JSON.stringify({ object: opts.object ?? (kind === "messenger" ? "page" : "instagram"), entry: [{ id: opts.entryId ?? ACCOUNT, time: Date.now(), messaging }] });
}
const incoming = (mid: string, text: string) => ({ sender: { id: CUSTOMER }, recipient: { id: ACCOUNT }, timestamp: Date.now(), message: { mid, text } });

describe.each(["messenger", "instagram"] as const)("%s webhook", (kind) => {
  it("answers Meta's handshake only with the right token", async () => {
    const { project } = await makeProject();
    const ch = await channel(project.id, kind);
    expect(await verifyMetaWebhook(ch.id, "subscribe", "verify-me", "777")).toBe("777");
    expect(await verifyMetaWebhook(ch.id, "subscribe", "wrong", "777")).toBeNull();
    expect(await verifyMetaWebhook("nope", "subscribe", "verify-me", "777")).toBeNull();
  });

  it("rejects unsigned or wrongly signed calls", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const ch = await channel(project.id, kind);
    const raw = body(kind, [incoming("m1", "hi")]);
    expect((await handleMetaWebhook(ch.id, raw, null)).status).toBe(401);
    expect((await handleMetaWebhook(ch.id, raw, `sha256=${hmacSha256("another-secret-value-here", raw)}`)).status).toBe(401);
    await drain();
    expect(calls).toHaveLength(0);
    expect(await sql`SELECT 1 FROM messages WHERE project_id = ${project.id}`).toHaveLength(0);
  });

  it("answers a customer once, with the profile name, and ignores echoes, receipts and foreign events", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const ch = await channel(project.id, kind);

    const raw = body(kind, [incoming("m1", "Здравствуйте! Сколько стоит стрижка бороды?")]);
    expect(await handleMetaWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 1 });
    expect(await handleMetaWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 0 }); // Meta retry
    const noise = body(kind, [
      { sender: { id: ACCOUNT }, recipient: { id: CUSTOMER }, timestamp: Date.now(), message: { mid: "echo1", text: "our own message", is_echo: true } },
      { sender: { id: CUSTOMER }, recipient: { id: ACCOUNT }, timestamp: Date.now(), read: { watermark: 1 } },
      { sender: { id: CUSTOMER }, recipient: { id: ACCOUNT }, timestamp: Date.now(), message: { mid: "v1", attachments: [{ type: "video", payload: { url: "https://x" } }] } },
    ]);
    expect(await handleMetaWebhook(ch.id, noise, sign(noise))).toMatchObject({ status: 200, handled: 0 });
    const foreign = body(kind, [incoming("m9", "hello")], { entryId: "999" });
    expect(await handleMetaWebhook(ch.id, foreign, sign(foreign))).toMatchObject({ status: 200, handled: 0 });
    const wrongObject = body(kind, [incoming("m10", "hello")], { object: "whatsapp_business_account" });
    expect(await handleMetaWebhook(ch.id, wrongObject, sign(wrongObject))).toMatchObject({ status: 200, handled: 0 });
    await drain();

    const sends = calls.filter((c) => c.url.endsWith(`/${ACCOUNT}/messages`) && (c.body as { message?: unknown })?.message);
    expect(sends).toHaveLength(1);
    expect(sends[0].auth).toBe(`Bearer ${TOKEN}`);
    expect(sends[0].body).toMatchObject({ recipient: { id: CUSTOMER } });
    expect(JSON.stringify(sends[0].body)).toContain("3 000 ₸");
    if (kind === "messenger") expect(sends[0].body).toMatchObject({ messaging_type: "RESPONSE" });
    else expect(sends[0].body).not.toHaveProperty("messaging_type");

    const [cu] = await sql`SELECT name, username, channel FROM customers WHERE project_id = ${project.id}`;
    expect(cu.channel).toBe(kind);
    expect(cu.name).toBe("Арман Муратов");
    expect(cu.username).toBe(kind === "instagram" ? "arman_m" : null);
    // the profile is only requested for new customers
    expect(calls.filter((c) => c.url.includes(`/${CUSTOMER}?`))).toHaveLength(1);
  });

  it("still answers when the profile cannot be read", async () => {
    const calls = fakeGraph({ noProfile: true });
    const { project } = await makeProject();
    const ch = await channel(project.id, kind);
    const raw = body(kind, [incoming("m1", "Do you work on Sunday?")]);
    expect(await handleMetaWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 1 });
    await drain();
    expect(calls.some((c) => c.url.endsWith(`/${ACCOUNT}/messages`) && (c.body as { message?: unknown })?.message)).toBe(true);
    const [cu] = await sql`SELECT name FROM customers WHERE project_id = ${project.id}`;
    expect(cu.name).toBeNull();
  });
});

describe("meta messages", () => {
  const ev = (message: Record<string, unknown>) => ({ sender: { id: CUSTOMER }, timestamp: 1765360800000, message: { mid: "mid1", ...message } });

  it("understands images, voice, files, likes, locations and button taps", () => {
    expect(normalizeMetaEvent("messenger", ev({ attachments: [{ type: "image", payload: { url: "https://scontent.xx.fbcdn.net/a.jpg" } }] }))).toMatchObject({ type: "image", mediaRef: "https://scontent.xx.fbcdn.net/a.jpg" });
    expect(normalizeMetaEvent("instagram", ev({ attachments: [{ type: "audio", payload: { url: "https://lookaside.fbsbx.com/a.mp4" } }] }))).toMatchObject({ type: "voice" });
    expect(normalizeMetaEvent("messenger", ev({ attachments: [{ type: "file", payload: { url: "https://cdn.fbsbx.com/x/price%20list.pdf" } }] }))).toMatchObject({ type: "file", mediaName: "price list.pdf" });
    expect(normalizeMetaEvent("messenger", ev({ attachments: [{ type: "image", payload: { url: "https://x", sticker_id: 369239263222822 } }] }))).toMatchObject({ type: "text", content: "👍" });
    expect(normalizeMetaEvent("messenger", ev({ attachments: [{ type: "location", payload: { coordinates: { lat: 51.1, long: 71.4 } } }] }))?.content).toContain("51.1");
    expect(normalizeMetaEvent("messenger", { sender: { id: CUSTOMER }, postback: { title: "Book a visit", payload: "BOOK" } })).toMatchObject({ type: "text", content: "Book a visit" });
    expect(normalizeMetaEvent("instagram", ev({ attachments: [{ type: "ig_reel", payload: { url: "https://x" } }] }))).toBeNull();
    expect(normalizeMetaEvent("messenger", ev({ text: "echo", is_echo: true }))).toBeNull();
    expect(normalizeMetaEvent("messenger", { sender: { id: "../x" }, message: { mid: "m", text: "hi" } })).toBeNull();
  });

  it("downloads attachments only from Meta's CDN hosts, without sending the token", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const ch = await channel(project.id, "messenger");
    const { buf, filename } = await messengerAdapter.downloadMedia(ch, "https://scontent.xx.fbcdn.net/v/t1/photo.jpg?sig=1");
    expect(buf.toString()).toBe("IMG");
    expect(filename).toBe("photo.jpg");
    expect(calls[0].auth).toBeNull();
    await expect(messengerAdapter.downloadMedia(ch, "https://evil.example.com/x.jpg")).rejects.toThrow("media_url_not_allowed");
    await expect(instagramAdapter.downloadMedia(ch, "http://scontent.xx.fbcdn.net/x.jpg")).rejects.toThrow("media_url_not_allowed");
    await expect(instagramAdapter.downloadMedia(ch, "not a url")).rejects.toThrow("bad_media_url");
  });

  it("explains the 24 hour rule and flags an expired token", async () => {
    fakeGraph({ sendError: { code: 10, error_subcode: 2018278, message: "outside allowed window" } });
    const { project } = await makeProject();
    const ch = await channel(project.id, "messenger");
    await expect(messengerAdapter.sendText(ch, CUSTOMER, "hello")).rejects.toThrow(/24 hours/);
    fakeGraph({ sendError: { code: 10, error_subcode: 2534022, message: "outside allowed window" } });
    await expect(instagramAdapter.sendText(ch, CUSTOMER, "hello")).rejects.toThrow(/24 hours/);
    fakeGraph({ sendError: { code: 190, message: "expired" } });
    await expect(messengerAdapter.sendText(ch, CUSTOMER, "hello")).rejects.toThrow();
    const [row] = await sql`SELECT status, last_error FROM channels WHERE id = ${ch.id}`;
    expect(row.status).toBe("error");
  });

  it("splits long answers to fit the platform limit", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const ch = await channel(project.id, "instagram");
    await instagramAdapter.sendText(ch, CUSTOMER, ("слово ".repeat(400)).trim());
    const sends = calls.filter((c) => (c.body as { message?: { text?: string } })?.message?.text);
    expect(sends.length).toBeGreaterThan(1);
    for (const s of sends) expect((s.body as { message: { text: string } }).message.text.length).toBeLessThanOrEqual(900);
  });
});

describe("meta connection", () => {
  it.each(["messenger", "instagram"] as const)("%s: checks credentials with Meta and never exposes secrets", async (kind) => {
    fakeGraph();
    const { project } = await makeProject();
    const info = await connectMeta(kind, project.id, { accountId: ACCOUNT, accessToken: TOKEN, appSecret: SECRET });
    expect(info).toMatchObject({ enabled: true, name: kind === "instagram" ? "@barber_astana" : "Barbershop Page", status: "active" });
    const shown = JSON.stringify(await metaInfo(kind, project.id));
    expect(shown).not.toContain(TOKEN);
    expect(shown).not.toContain(SECRET);
    expect(shown).toMatch(/\/api\/meta\/[0-9a-f-]{36}/);
    expect(await metaInfo(kind === "instagram" ? "messenger" : "instagram", project.id)).toEqual({ enabled: false });
  });

  it("rejects bad credentials and accounts used by another bot", async () => {
    fakeGraph({ badToken: true });
    const { project } = await makeProject();
    await expect(connectMeta("messenger", project.id, { accountId: ACCOUNT, accessToken: TOKEN, appSecret: SECRET })).rejects.toMatchObject({ status: 400, code: "meta_rejected_credentials" });
    fakeGraph();
    const other = await makeProject();
    await channel(other.project.id, "messenger");
    await expect(connectMeta("messenger", project.id, { accountId: ACCOUNT, accessToken: TOKEN, appSecret: SECRET })).rejects.toMatchObject({ status: 409 });
  });

  it("keeps the WhatsApp and Meta webhooks apart", async () => {
    fakeGraph();
    const { project } = await makeProject();
    const ch = await channel(project.id, "messenger");
    const raw = body("messenger", [incoming("m1", "hi")]);
    expect((await handleWhatsappWebhook(ch.id, raw, sign(raw))).status).toBe(404);
    const [wa] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, webhook_secret)
      VALUES (${project.id}, 'whatsapp', ${encrypt(JSON.stringify({ token: TOKEN, appSecret: SECRET }))}, '123456789', 'v') RETURNING id`;
    expect((await handleMetaWebhook(wa.id, raw, sign(raw))).status).toBe(404);
  });
});

describe("24 hour window", () => {
  it("does not plan reminders outside the window for Instagram and Messenger", async () => {
    fakeGraph();
    const { project } = await makeProject();
    await sql`UPDATE projects SET followups = '{"enabled":true,"delays_minutes":[60,1440]}'::jsonb WHERE id = ${project.id}`;
    const ch = await channel(project.id, "instagram");
    const raw = body("instagram", [incoming("m77", "Hello, do you work on Sunday?")]);
    await handleMetaWebhook(ch.id, raw, sign(raw));
    const [conv] = await sql`SELECT id FROM conversations WHERE project_id = ${project.id}`;
    await scheduleFollowups(project.id, conv.id, 0);
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id} AND status = 'scheduled'`).toHaveLength(1);
    await scheduleFollowups(project.id, conv.id, 1);
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id} AND status = 'scheduled'`).toHaveLength(0);
  });
});
