import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import {
  chatJid,
  disconnectWhatsappQr,
  normalizeWaMessage,
  processWaMessage,
  setWhatsappQrSocketFactory,
  startWhatsappQr,
  stopAllWhatsappQrSessions,
  syncWhatsappQrSessions,
  whatsappQrAdapter,
  whatsappQrInfo,
  type WaSocket,
} from "@/server/channels/whatsapp-qr";
import { clearAuthState, loadDbAuthState } from "@/server/channels/wa-auth-state";
import type { ChannelRow } from "@/server/channels/types";
import { scheduleFollowups } from "@/server/engine/followups";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);

const CUSTOMER = "77023367482@s.whatsapp.net";

class FakeSock implements WaSocket {
  handlers = new Map<string, ((a: unknown) => void)[]>();
  sent: { jid: string; content: Record<string, unknown> }[] = [];
  presence: string[] = [];
  ended = false;
  loggedOut = false;
  user = { id: "77011112222:7@s.whatsapp.net", name: "Owner" };
  ev = { on: (e: string, h: (a: unknown) => void) => void (this.handlers.get(e) ?? this.handlers.set(e, []).get(e)!).push(h) };
  emit(e: string, arg: unknown) {
    for (const h of this.handlers.get(e) ?? []) h(arg);
  }
  async sendMessage(jid: string, content: Record<string, unknown>) {
    this.sent.push({ jid, content });
    return { key: { id: `BAE5SENT${this.sent.length}` } };
  }
  async sendPresenceUpdate(type: string) {
    this.presence.push(type);
  }
  async logout() {
    this.loggedOut = true;
  }
  end() {
    this.ended = true;
  }
}

const socks: FakeSock[] = [];
const waitFor = async (cond: () => boolean | Promise<boolean>, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("waitFor timed out");
};
/** Run the worker until the bot has sent `n` messages: the reply job is queued a moment after the message is stored, so a single drain() can run before it exists. */
const answered = async (sock: { sent: unknown[] }, n: number) => {
  await waitFor(async () => {
    await drain();
    return sock.sent.length >= n;
  });
  await drain(); // and once more, so a duplicate reply would show up
};
const waState = async (projectId: string) => (await whatsappQrInfo(projectId)) as { enabled: boolean; state?: string; number?: string | null; qr?: string | null; last_error?: string | null };

beforeEach(async () => {
  await resetDb();
  socks.length = 0;
  setWhatsappQrSocketFactory(async () => {
    const s = new FakeSock();
    socks.push(s);
    return s;
  });
});
afterEach(async () => {
  await stopAllWhatsappQrSessions();
  setWhatsappQrSocketFactory(null);
});

/** Link a fake device: channel row + session + QR + scan. */
async function linked(projectId: string) {
  await startWhatsappQr(projectId);
  await syncWhatsappQrSessions();
  await waitFor(() => socks.length === 1 && (socks[0].handlers.get("connection.update")?.length ?? 0) > 0);
  const sock = socks[0];
  sock.emit("connection.update", { qr: "2@fakeqrpayload,abc,def" });
  sock.emit("connection.update", { connection: "open" });
  await waitFor(async () => (await waState(projectId)).state === "linked");
  const [ch] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp_qr'`;
  return { sock, ch: ch as unknown as ChannelRow };
}

const textMsg = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  key: { remoteJid: CUSTOMER, fromMe: false, id },
  pushName: "Арман Муратов",
  messageTimestamp: Math.floor(Date.now() / 1000),
  message: { conversation: text },
  ...extra,
});

describe("whatsapp qr messages", () => {
  it("normalizes text, media, contacts and locations; skips groups, reactions and stickers", () => {
    const key = (id: string, jid = CUSTOMER) => ({ remoteJid: jid, fromMe: false, id });
    const ts = 1765360800;
    expect(normalizeWaMessage({ key: key("1"), pushName: "Арман", messageTimestamp: ts, message: { conversation: "Сколько стоит?" } })).toMatchObject({ type: "text", content: "Сколько стоит?", customerName: "Арман", phone: "+77023367482", customerExternalId: CUSTOMER, channel: "whatsapp_qr" });
    expect(normalizeWaMessage({ key: key("2"), message: { extendedTextMessage: { text: "link text" } } })?.content).toBe("link text");
    expect(normalizeWaMessage({ key: key("3"), message: { ephemeralMessage: { message: { conversation: "disappearing" } } } })?.content).toBe("disappearing");
    const img = normalizeWaMessage({ key: key("4"), message: { imageMessage: { caption: "this", mimetype: "image/jpeg", mediaKey: new Uint8Array([1, 2, 3]), directPath: "/v/x", url: "https://mmg.whatsapp.net/x", fileLength: 100 } } });
    expect(img).toMatchObject({ type: "image", content: "this", mediaMime: "image/jpeg" });
    expect(JSON.parse(img!.mediaRef!)).toMatchObject({ t: "image", p: "/v/x", l: 100 });
    expect(normalizeWaMessage({ key: key("5"), message: { audioMessage: { ptt: true, mimetype: "audio/ogg; codecs=opus", mediaKey: new Uint8Array([1]), directPath: "/v/a" } } })).toMatchObject({ type: "voice" });
    expect(normalizeWaMessage({ key: key("6"), message: { documentMessage: { fileName: "price.pdf", mimetype: "application/pdf", mediaKey: new Uint8Array([1]), directPath: "/v/d" } } })).toMatchObject({ type: "file", mediaName: "price.pdf" });
    expect(normalizeWaMessage({ key: key("7"), message: { contactMessage: { displayName: "Aigerim", vcard: "BEGIN:VCARD\nTEL;type=CELL:+7 701 234 56 78\nEND:VCARD" } } })).toMatchObject({ type: "contact", phone: "+77012345678" });
    expect(normalizeWaMessage({ key: key("8"), message: { locationMessage: { degreesLatitude: 51.1, degreesLongitude: 71.4, name: "Shop" } } })?.content).toContain("Shop");
    expect(normalizeWaMessage({ key: key("9"), message: { reactionMessage: { text: "👍" } } })).toBeNull();
    expect(normalizeWaMessage({ key: key("10"), message: { stickerMessage: {} } })).toBeNull();
    expect(normalizeWaMessage({ key: key("11", "120363000000000000@g.us"), message: { conversation: "group" } })).toBeNull();
    expect(normalizeWaMessage({ key: key("12", "status@broadcast"), message: { conversation: "status" } })).toBeNull();
  });

  it("answers the phone-number address when WhatsApp hides it behind a LID", () => {
    expect(chatJid({ remoteJid: "9988@lid", remoteJidAlt: "77023367482@s.whatsapp.net" })).toBe("77023367482@s.whatsapp.net");
    expect(chatJid({ remoteJid: "9988@lid" })).toBe("9988@lid");
    expect(normalizeWaMessage({ key: { remoteJid: "9988@lid", id: "1" }, message: { conversation: "hi" } })?.phone).toBeUndefined();
  });
});

describe("whatsapp qr session storage", () => {
  it("keeps the linked device across restarts, encrypted at rest", async () => {
    const { project } = await makeProject();
    const [ch] = await sql`INSERT INTO channels (project_id, type, config) VALUES (${project.id}, 'whatsapp_qr', '{}'::jsonb) RETURNING id`;
    const a = await loadDbAuthState(ch.id);
    const secret = Buffer.from(a.state.creds.advSecretKey, "base64").toString("hex");
    await a.saveCreds();
    await a.state.keys.set({ "pre-key": { "7": { private: Buffer.from("private-bytes"), public: Buffer.from("public-bytes") } } });

    const b = await loadDbAuthState(ch.id); // "after a restart"
    expect(Buffer.from(b.state.creds.advSecretKey, "base64").toString("hex")).toBe(secret);
    const got = await b.state.keys.get("pre-key", ["7", "8"]);
    expect(Buffer.from(got["7"].private).toString()).toBe("private-bytes");
    expect(got["8"]).toBeUndefined();

    const rows = await sql`SELECT value FROM wa_auth WHERE channel_id = ${ch.id}`;
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const r of rows) expect(r.value).not.toContain("private-bytes");

    await clearAuthState(ch.id);
    expect(await sql`SELECT 1 FROM wa_auth WHERE channel_id = ${ch.id}`).toHaveLength(0);
  });
});

describe("whatsapp qr linking", () => {
  it("shows a QR code, links the device and records the number", async () => {
    const { project } = await makeProject();
    expect(await waState(project.id)).toMatchObject({ enabled: false });
    await startWhatsappQr(project.id);
    expect(await waState(project.id)).toMatchObject({ enabled: true, state: "pairing", qr: null });
    await syncWhatsappQrSessions();
    await waitFor(() => (socks[0]?.handlers.get("connection.update")?.length ?? 0) > 0);
    socks[0].emit("connection.update", { qr: "2@fakeqrpayload,abc,def" });
    await waitFor(async () => !!(await waState(project.id)).qr);
    expect((await waState(project.id)).qr).toMatch(/^data:image\/png;base64,/);
    socks[0].emit("connection.update", { connection: "open" });
    await waitFor(async () => (await waState(project.id)).state === "linked");
    expect(await waState(project.id)).toMatchObject({ state: "linked", number: "+77011112222", qr: null });
    const [ch] = await sql`SELECT external_id, status FROM channels WHERE project_id = ${project.id} AND type = 'whatsapp_qr'`;
    expect(ch).toMatchObject({ external_id: "77011112222", status: "active" });
  });

  it("reconnects after scanning (restart required) and after a dropped connection, but not after being unlinked", async () => {
    const { project } = await makeProject();
    const { sock } = await linked(project.id);
    sock.emit("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: 515 } } } });
    await waitFor(() => socks.length === 2);
    expect(sock.ended).toBe(true);
    socks[1].emit("connection.update", { connection: "open" });
    await waitFor(async () => (await waState(project.id)).state === "linked");

    // network drop: shown as reconnecting, then retried
    socks[1].emit("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: 408 } } } });
    await waitFor(async () => (await waState(project.id)).state === "connecting");

    // unlinked from the phone: stop for good and forget the keys
    const sessionsBefore = socks.length;
    await waitFor(() => socks.length === sessionsBefore + 1, 6000);
    const last = socks[socks.length - 1];
    last.emit("connection.update", { connection: "open" });
    await waitFor(async () => (await waState(project.id)).state === "linked");
    last.emit("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: 401 } } } });
    await waitFor(async () => (await waState(project.id)).state === "logged_out");
    const info = await waState(project.id);
    expect(info.last_error).toContain("unlinked");
    expect(await sql`SELECT 1 FROM wa_auth WHERE channel_id IN (SELECT id FROM channels WHERE project_id = ${project.id})`).toHaveLength(0);
    await syncWhatsappQrSessions();
    await new Promise((r) => setTimeout(r, 200));
    expect(socks.length).toBe(sessionsBefore + 1); // no new connection until the owner asks
    const [ch] = await sql`SELECT status FROM channels WHERE project_id = ${project.id}`;
    void ch;

    // "link again": a fresh session with a fresh QR
    await startWhatsappQr(project.id);
    await syncWhatsappQrSessions();
    await waitFor(() => socks.length === sessionsBefore + 2);
    expect((await waState(project.id)).state).toBe("pairing");
  }, 20000);

  it("gives up with a clear message when the QR code is never scanned", async () => {
    const { project } = await makeProject();
    await startWhatsappQr(project.id);
    await syncWhatsappQrSessions();
    await waitFor(() => (socks[0]?.handlers.get("connection.update")?.length ?? 0) > 0);
    socks[0].emit("connection.update", { connection: "close", lastDisconnect: { error: { message: "QR refs attempts ended", output: { statusCode: 408 } } } });
    await waitFor(async () => (await waState(project.id)).state === "qr_expired");
    expect((await waState(project.id)).last_error).toContain("QR");
  });

  it("says so when this server cannot reach WhatsApp at all", async () => {
    const { project } = await makeProject();
    await startWhatsappQr(project.id);
    await syncWhatsappQrSessions();
    await waitFor(() => (socks[0]?.handlers.get("connection.update")?.length ?? 0) > 0);
    socks[0].emit("connection.update", { connection: "close", lastDisconnect: { error: { message: "WebSocket Error (getaddrinfo ENOTFOUND web.whatsapp.com)", output: { statusCode: 408 } } } });
    await waitFor(async () => (await waState(project.id)).state === "error");
    expect((await waState(project.id)).last_error).toMatch(/cannot reach WhatsApp.*ENOTFOUND/);
  });

  it("does not take over a session that another worker holds", async () => {
    const { project } = await makeProject();
    await startWhatsappQr(project.id);
    await sql`UPDATE channels SET config = config || ${sql.json({ lease_owner: "someone-else", lease_until: new Date(Date.now() + 60000).toISOString() })}::jsonb WHERE project_id = ${project.id}`;
    await syncWhatsappQrSessions();
    await new Promise((r) => setTimeout(r, 150));
    expect(socks).toHaveLength(0);
  });

  it("limits how many numbers one server links", async () => {
    process.env.WHATSAPP_QR_MAX_SESSIONS = "1";
    try {
      const a = await makeProject();
      const b = await makeProject();
      await startWhatsappQr(a.project.id);
      await expect(startWhatsappQr(b.project.id)).rejects.toMatchObject({ status: 409, code: "whatsapp_qr_capacity" });
    } finally {
      delete process.env.WHATSAPP_QR_MAX_SESSIONS;
    }
  });

  it("unlinks through the worker, which logs the device out of WhatsApp", async () => {
    const { project } = await makeProject();
    const { sock } = await linked(project.id);
    await sql`INSERT INTO heartbeats (name, beat_at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET beat_at = now()`;
    const done = disconnectWhatsappQr(project.id);
    await waitFor(async () => (await sql`SELECT 1 FROM channels WHERE project_id = ${project.id} AND config->>'command' = 'logout'`).length === 1);
    await syncWhatsappQrSessions(); // the worker's next round
    await done;
    expect(sock.loggedOut).toBe(true);
    expect(sock.ended).toBe(true);
    expect(await waState(project.id)).toMatchObject({ enabled: false });
    expect(await sql`SELECT 1 FROM wa_auth`).toHaveLength(0);
  });
});

describe("whatsapp qr conversations", () => {
  it("answers a customer who wrote first, once, and ignores history, groups and old messages", async () => {
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const { sock } = await linked(project.id);

    sock.emit("messages.upsert", { type: "append", messages: [textMsg("OLD1", "history sync, not new")] });
    sock.emit("messages.upsert", { type: "notify", messages: [{ ...textMsg("GRP1", "hi group"), key: { remoteJid: "120363000000000000@g.us", id: "GRP1", fromMe: false, participant: CUSTOMER } }] });
    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("STALE1", "very old", { messageTimestamp: Math.floor(Date.now() / 1000) - 7200 })] });
    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("IN1", "Здравствуйте! Сколько стоит стрижка бороды? Меня зовут Арман, +7 702 336 74 82")] });
    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("IN1", "Здравствуйте! Сколько стоит стрижка бороды? Меня зовут Арман, +7 702 336 74 82")] }); // delivered twice
    await waitFor(async () => (await sql`SELECT 1 FROM messages WHERE project_id = ${project.id}`).length >= 1);
    await answered(sock, 1);

    expect(sock.sent.filter((s) => s.content.text)).toHaveLength(1);
    expect(sock.sent[0].jid).toBe(CUSTOMER);
    expect(String(sock.sent[0].content.text)).toContain("+77023367482");
    const [cu] = await sql`SELECT name, phone, channel FROM customers WHERE project_id = ${project.id}`;
    expect(cu).toMatchObject({ phone: "+77023367482", channel: "whatsapp_qr" });
    expect(await sql`SELECT 1 FROM conversations WHERE project_id = ${project.id}`).toHaveLength(1);
    expect(await sql`SELECT 1 FROM leads WHERE project_id = ${project.id}`).toHaveLength(1);
  });

  it("steps back when the owner writes from the phone, but ignores the echo of its own replies", async () => {
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const { sock, ch } = await linked(project.id);
    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("IN1", "Сколько стоит стрижка бороды?")] });
    await waitFor(async () => (await sql`SELECT 1 FROM messages WHERE project_id = ${project.id}`).length >= 1);
    await answered(sock, 1);
    expect(sock.sent).toHaveLength(1);
    const ownId = "BAE5SENT1";

    // WhatsApp echoes our own message back as "fromMe": nothing changes
    expect(await processWaMessage(ch, { key: { remoteJid: CUSTOMER, fromMe: true, id: ownId }, message: { conversation: "bot text" } }, { ownerDelayMs: 0 })).toBe("own");
    const [c1] = await sql`SELECT mode FROM conversations WHERE project_id = ${project.id}`;
    expect(c1.mode).toBe("ai");

    // The owner types in the chat on the phone: a human is handling it now
    expect(await processWaMessage(ch, { key: { remoteJid: CUSTOMER, fromMe: true, id: "PHONE1" }, message: { conversation: "Hi, yes we do, come at 12" } }, { ownerDelayMs: 0 })).toBe("owner");
    const [c2] = await sql`SELECT mode FROM conversations WHERE project_id = ${project.id}`;
    expect(c2.mode).toBe("human");
    expect(await sql`SELECT 1 FROM messages WHERE project_id = ${project.id} AND sender = 'owner'`).toHaveLength(1);

    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("IN2", "Great, see you")] });
    await new Promise((r) => setTimeout(r, 200));
    await drain();
    expect(sock.sent).toHaveLength(1); // no second reply

    // A chat the owner started themselves is none of the bot's business
    expect(await processWaMessage(ch, { key: { remoteJid: "77010000000@s.whatsapp.net", fromMe: true, id: "PHONE2" }, message: { conversation: "hello" } }, { ownerDelayMs: 0 })).toBe("ignored");
    expect(await sql`SELECT 1 FROM conversations WHERE project_id = ${project.id}`).toHaveLength(1);
  });

  it("never plans reminders", async () => {
    const { project } = await makeProject();
    await sql`UPDATE projects SET followups = '{"enabled":true,"delays_minutes":[60,1440]}'::jsonb WHERE id = ${project.id}`;
    const { sock } = await linked(project.id);
    sock.emit("messages.upsert", { type: "notify", messages: [textMsg("IN1", "Do you work on Sunday?")] });
    await waitFor(async () => (await sql`SELECT 1 FROM conversations WHERE project_id = ${project.id}`).length === 1);
    await drain();
    const [conv] = await sql`SELECT id FROM conversations WHERE project_id = ${project.id}`;
    await scheduleFollowups(project.id, conv.id, 0);
    expect(await sql`SELECT 1 FROM followup_jobs WHERE conversation_id = ${conv.id}`).toHaveLength(0);
  });
});

describe("whatsapp qr sending", () => {
  it("caps the hourly volume to protect the number", async () => {
    const { project } = await makeProject();
    const { sock, ch } = await linked(project.id);
    let blocked = 0;
    for (let i = 0; i < 252; i++) {
      try {
        await whatsappQrAdapter.sendText(ch, CUSTOMER, `m${i}`);
      } catch (e) {
        if ((e as Error).message.startsWith("whatsapp_qr_hourly_limit")) blocked++;
      }
    }
    expect(blocked).toBe(2);
    expect(sock.sent).toHaveLength(250);
  });

  it("hands messages typed in the dashboard to the worker, and shows 'typing' while answering", async () => {
    const { project } = await makeProject();
    const { sock, ch } = await linked(project.id);
    await whatsappQrAdapter.sendTyping(ch, CUSTOMER);
    expect(sock.presence).toEqual(["composing"]);
    await stopAllWhatsappQrSessions(); // the web process has no WhatsApp connection of its own
    expect(await whatsappQrAdapter.sendText(ch, CUSTOMER, "Hello from the owner")).toBeUndefined();
    const [job] = await sql`SELECT type, payload FROM jobs WHERE type = 'wa_qr.send'`;
    expect(job.payload).toMatchObject({ channelId: ch.id, jid: CUSTOMER, text: "Hello from the owner" });
  });

  it("refuses media references that point outside WhatsApp", async () => {
    const { project } = await makeProject();
    const { ch } = await linked(project.id);
    await expect(whatsappQrAdapter.downloadMedia(ch, "not json")).rejects.toThrow("bad_media_ref");
    await expect(whatsappQrAdapter.downloadMedia(ch, JSON.stringify({ t: "image", k: "AQID", p: "/v/x", u: "https://evil.example.com/x" }))).rejects.toThrow("media_url_not_allowed");
    await expect(whatsappQrAdapter.downloadMedia(ch, JSON.stringify({ t: "image", k: "AQID", p: "/v/x", l: 99999999 }))).rejects.toThrow("file_too_large");
  });
});
