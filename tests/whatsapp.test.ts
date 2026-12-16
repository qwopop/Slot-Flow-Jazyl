import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { encrypt, hmacSha256 } from "@/server/crypto";
import { closeSql, sql } from "@/server/db";
import {
  connectWhatsapp,
  handleWhatsappWebhook,
  normalizeWhatsappMessage,
  setWhatsappFetch,
  verifyWebhook,
  whatsappAdapter,
  whatsappInfo,
} from "@/server/channels/whatsapp";
import type { ChannelRow } from "@/server/channels/types";
import { scheduleCustomFollowup, scheduleFollowups } from "@/server/engine/followups";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setWhatsappFetch(null));

const PHONE_ID = "109876543210987";
const SECRET = "0123456789abcdef0123456789abcdef";
const TOKEN = "EAAG" + "x".repeat(40);

interface Call {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
  auth: string | null;
}

/** A fake Meta Graph API: records calls, answers like the real one. */
function fakeGraph(opts: { sendError?: { code: number; message: string }; badToken?: boolean } = {}) {
  const calls: Call[] = [];
  setWhatsappFetch(async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null, auth: headers.get("authorization") });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (opts.badToken) return json(401, { error: { message: "Invalid OAuth access token.", code: 190 } });
    if (url.endsWith("/messages")) {
      if (opts.sendError) return json(400, { error: opts.sendError });
      return json(200, { messages: [{ id: `wamid.out${calls.length}` }] });
    }
    if (url.includes("/media-1")) return json(200, { url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1", mime_type: "audio/ogg; codecs=opus", file_size: 5 });
    if (new URL(url).hostname === "lookaside.fbsbx.com") return new Response(Buffer.from("OggS1"), { status: 200 });
    if (url.includes("/evil-1")) return json(200, { url: "https://evil.example.com/x", mime_type: "audio/ogg" });
    return json(200, { display_phone_number: "+7 701 000 00 00", verified_name: "Barber" });
  });
  return calls;
}

async function waChannel(projectId: string, phoneId = PHONE_ID) {
  const [c] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, webhook_secret)
    VALUES (${projectId}, 'whatsapp', ${encrypt(JSON.stringify({ token: TOKEN, appSecret: SECRET }))}, ${phoneId}, '+7 701 000 00 00', 'verify-me') RETURNING *`;
  return c as unknown as ChannelRow;
}

function payload(messages: unknown[], opts: { phoneId?: string; contacts?: unknown[] } = {}) {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: opts.phoneId ?? PHONE_ID }, contacts: opts.contacts ?? [{ wa_id: "77023367482", profile: { name: "Арман Муратов" } }], messages } }] }],
  });
}
const sign = (raw: string) => `sha256=${hmacSha256(SECRET, raw)}`;
const textMsg = (id: string, body: string) => ({ id, from: "77023367482", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body } });

describe("whatsapp webhook", () => {
  it("answers Meta's verification handshake only with the right token", async () => {
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    expect(await verifyWebhook(ch.id, "subscribe", "verify-me", "12345")).toBe("12345");
    expect(await verifyWebhook(ch.id, "subscribe", "wrong", "12345")).toBeNull();
    expect(await verifyWebhook(ch.id, "unsubscribe", "verify-me", "12345")).toBeNull();
    expect(await verifyWebhook("not-a-uuid", "subscribe", "verify-me", "12345")).toBeNull();
  });

  it("rejects unsigned or wrongly signed calls", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    const raw = payload([textMsg("wamid.1", "hi")]);
    expect((await handleWhatsappWebhook(ch.id, raw, null)).status).toBe(401);
    expect((await handleWhatsappWebhook(ch.id, raw, `sha256=${hmacSha256("another-secret-value", raw)}`)).status).toBe(401);
    expect((await handleWhatsappWebhook(ch.id, raw + " ", sign(raw))).status).toBe(401); // body changed after signing
    await drain();
    expect(calls).toHaveLength(0);
    expect(await sql`SELECT 1 FROM messages WHERE project_id = ${project.id}`).toHaveLength(0);
  });

  it("answers a customer, saves name and phone, and ignores repeated deliveries and status updates", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const ch = await waChannel(project.id);

    const raw = payload([textMsg("wamid.1", "Здравствуйте! Сколько стоит стрижка бороды?")]);
    const r = await handleWhatsappWebhook(ch.id, raw, sign(raw));
    expect(r).toMatchObject({ status: 200, handled: 1 });
    // Meta retried the same delivery: not processed twice
    expect(await handleWhatsappWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 0 });
    // delivery receipts carry no messages
    const statuses = JSON.stringify({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: "wamid.out1", status: "delivered" }] } }] }] });
    expect(await handleWhatsappWebhook(ch.id, statuses, sign(statuses))).toMatchObject({ status: 200, handled: 0 });
    await drain();

    const sends = calls.filter((c) => c.url.endsWith(`/${PHONE_ID}/messages`));
    expect(sends).toHaveLength(1);
    expect(sends[0].auth).toBe(`Bearer ${TOKEN}`);
    expect(sends[0].body).toMatchObject({ messaging_product: "whatsapp", to: "77023367482", type: "text" });
    expect(JSON.stringify(sends[0].body)).toContain("3 000 ₸");

    const [cu] = await sql`SELECT name, phone, channel FROM customers WHERE project_id = ${project.id}`;
    expect(cu).toMatchObject({ name: "Арман Муратов", phone: "+77023367482", channel: "whatsapp" });
    const [ev] = await sql`SELECT last_event_at FROM channels WHERE id = ${ch.id}`;
    expect(ev.last_event_at).not.toBeNull();
  });

  it("ignores messages addressed to a different phone number id", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    const raw = payload([textMsg("wamid.9", "hello")], { phoneId: "999999999" });
    expect(await handleWhatsappWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 0 });
    await drain();
    expect(calls).toHaveLength(0);
  });
});

describe("whatsapp messages", () => {
  it("understands voice, images, documents, buttons and locations; skips reactions", () => {
    const base = { from: "77023367482", timestamp: "1765360800" };
    expect(normalizeWhatsappMessage({ ...base, id: "a", type: "audio", audio: { id: "media-1", mime_type: "audio/ogg; codecs=opus" } })).toMatchObject({ type: "voice", mediaRef: "media-1" });
    expect(normalizeWhatsappMessage({ ...base, id: "b", type: "image", image: { id: "m2", caption: "this one" } })).toMatchObject({ type: "image", content: "this one", mediaMime: "image/jpeg" });
    expect(normalizeWhatsappMessage({ ...base, id: "c", type: "document", document: { id: "m3", filename: "price.pdf", mime_type: "application/pdf" } })).toMatchObject({ type: "file", mediaName: "price.pdf" });
    expect(normalizeWhatsappMessage({ ...base, id: "d", type: "interactive", interactive: { button_reply: { title: "Yes, book" } } })).toMatchObject({ type: "text", content: "Yes, book" });
    expect(normalizeWhatsappMessage({ ...base, id: "e", type: "location", location: { latitude: 51.1, longitude: 71.4, name: "Shop" } })?.content).toContain("Shop");
    expect(normalizeWhatsappMessage({ ...base, id: "f", type: "reaction" })).toBeNull();
    expect(normalizeWhatsappMessage({ ...base, id: "g", type: "text", text: { body: "" } })).toBeNull();
    expect(normalizeWhatsappMessage({ ...base, from: "../../x", id: "h", type: "text", text: { body: "hi" } })).toBeNull();
  });

  it("downloads media only from WhatsApp/Meta hosts", async () => {
    fakeGraph();
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    const { buf, filename } = await whatsappAdapter.downloadMedia(ch, "media-1");
    expect(buf.toString()).toBe("OggS1");
    expect(filename).toBe("media-1.ogg");
    await expect(whatsappAdapter.downloadMedia(ch, "evil-1")).rejects.toThrow("media_url_not_allowed");
    await expect(whatsappAdapter.downloadMedia(ch, "../etc")).rejects.toThrow("bad_media_id");
  });

  it("explains the 24 hour rule when WhatsApp refuses a late reply", async () => {
    fakeGraph({ sendError: { code: 131047, message: "Re-engagement message" } });
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    await expect(whatsappAdapter.sendText(ch, "77023367482", "hello")).rejects.toThrow(/24 hours/);
  });

  it("marks the channel when the access token has expired", async () => {
    fakeGraph({ sendError: { code: 190, message: "Error validating access token" } });
    const { project } = await makeProject();
    const ch = await waChannel(project.id);
    await expect(whatsappAdapter.sendText(ch, "77023367482", "hello")).rejects.toThrow();
    const [row] = await sql`SELECT status, last_error FROM channels WHERE id = ${ch.id}`;
    expect(row.status).toBe("error");
    expect(row.last_error).toContain("token");
  });
});

describe("whatsapp connection", () => {
  it("checks the credentials with Meta and never exposes the secrets", async () => {
    const calls = fakeGraph();
    const { project } = await makeProject();
    const info = await connectWhatsapp(project.id, { phoneNumberId: PHONE_ID, accessToken: TOKEN, appSecret: SECRET });
    expect(info).toMatchObject({ enabled: true, number: "+7 701 000 00 00", status: "active" });
    expect(calls[0].url).toContain(`/${PHONE_ID}?fields=`);
    const shown = JSON.stringify(await whatsappInfo(project.id));
    expect(shown).not.toContain(TOKEN);
    expect(shown).not.toContain(SECRET);
    expect(shown).toMatch(/\/api\/whatsapp\/[0-9a-f-]{36}/);
    const [row] = await sql`SELECT credentials_enc FROM channels WHERE project_id = ${project.id} AND type = 'whatsapp'`;
    expect(row.credentials_enc).not.toContain(TOKEN);
  });

  it("rejects bad credentials and numbers that belong to another bot", async () => {
    fakeGraph({ badToken: true });
    const { project } = await makeProject();
    await expect(connectWhatsapp(project.id, { phoneNumberId: PHONE_ID, accessToken: TOKEN, appSecret: SECRET })).rejects.toMatchObject({ status: 400, code: "whatsapp_rejected_credentials" });
    expect(await whatsappInfo(project.id)).toEqual({ enabled: false });

    fakeGraph();
    const other = await makeProject();
    await waChannel(other.project.id);
    await expect(connectWhatsapp(project.id, { phoneNumberId: PHONE_ID, accessToken: TOKEN, appSecret: SECRET })).rejects.toMatchObject({ status: 409 });
  });
});

describe("whatsapp 24 hour window", () => {
  it("only plans reminders that still fit inside the window", async () => {
    fakeGraph();
    const { project } = await makeProject();
    await sql`UPDATE projects SET followups = '{"enabled":true,"delays_minutes":[60,1440]}'::jsonb WHERE id = ${project.id}`;
    const ch = await waChannel(project.id);
    const raw = payload([textMsg("wamid.77", "Hello, do you work on Sunday?")]);
    await handleWhatsappWebhook(ch.id, raw, sign(raw));
    const [conv] = await sql`SELECT id FROM conversations WHERE project_id = ${project.id}`;

    await scheduleFollowups(project.id, conv.id, 0); // after 1 hour: allowed
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id} AND status = 'scheduled'`).toHaveLength(1);
    await scheduleFollowups(project.id, conv.id, 1); // after 24 hours: outside the window
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id} AND status = 'scheduled'`).toHaveLength(0);
    await scheduleCustomFollowup(conv.id, project.id, 26 * 60, "later");
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id} AND status = 'scheduled'`).toHaveLength(0);
  });
});
