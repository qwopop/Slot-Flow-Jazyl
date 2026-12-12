import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encrypt, hmacSha256 } from "@/server/crypto";
import { closeSql, sql } from "@/server/db";
import { resetBreakers } from "@/server/resilience";
import { connectViber, disconnectViber, handleViberWebhook, normalizeViberEvent, setViberFetch, viberAdapter, viberHealth, viberInfo } from "@/server/channels/viber";
import type { ChannelRow } from "@/server/channels/types";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => {
  setViberFetch(null);
  vi.restoreAllMocks();
});

// Fixtures are built at runtime so no token-shaped literal sits in the repository (gitleaks).
const TOKEN = `${"a".repeat(16)}-${"b".repeat(16)}-${"c".repeat(16)}`;
const ACCOUNT = "pa:account-1";
const CUSTOMER = "viber-user-1";

interface Call {
  path: string;
  body: Record<string, unknown>;
  token: string | null;
}

/** A fake Viber Bot API. Viber answers HTTP 200 and puts the result in `status`. */
function fakeViber(opts: { badToken?: boolean; webhookError?: boolean; sendStatus?: number; accountId?: string } = {}) {
  const calls: Call[] = [];
  setViberFetch(async (url, init) => {
    const path = new URL(url).pathname.replace("/pa/", "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ path, body, token: new Headers(init?.headers).get("x-viber-auth-token") });
    const reply = (data: Record<string, unknown>) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
    if (opts.badToken) return reply({ status: 2, status_message: "invalidAuthenticationToken" });
    if (path === "get_account_info") return reply({ status: 0, status_message: "ok", id: opts.accountId ?? ACCOUNT, name: "Barbershop Bot" });
    if (path === "set_webhook") return opts.webhookError ? reply({ status: 1, status_message: "badData" }) : reply({ status: 0, status_message: "ok" });
    if (path === "send_message") return reply({ status: opts.sendStatus ?? 0, status_message: "ok", message_token: 4912661846655238145 });
    return reply({ status: 1, status_message: "unknown" });
  });
  return calls;
}

async function channel(projectId: string) {
  const [c] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name)
    VALUES (${projectId}, 'viber', ${encrypt(TOKEN)}, ${ACCOUNT}, 'Barbershop Bot') RETURNING *`;
  return c as unknown as ChannelRow;
}

const sign = (raw: string) => hmacSha256(TOKEN, raw);
const message = (token: number, message: Record<string, unknown>) => JSON.stringify({ event: "message", timestamp: 1765360800000, message_token: token, sender: { id: CUSTOMER, name: "Арман" }, message });
const text = (token: number, t: string) => message(token, { type: "text", text: t });

describe("viber webhook", () => {
  it("rejects unsigned, wrongly signed and unknown-channel calls", async () => {
    const calls = fakeViber();
    const { project } = await makeProject();
    const ch = await channel(project.id);
    const raw = text(1, "hi");
    expect((await handleViberWebhook(ch.id, raw, null)).status).toBe(401);
    expect((await handleViberWebhook(ch.id, raw, hmacSha256("another-token", raw))).status).toBe(401);
    expect((await handleViberWebhook("not-a-uuid", raw, sign(raw))).status).toBe(404);
    expect((await handleViberWebhook("00000000-0000-0000-0000-000000000000", raw, sign(raw))).status).toBe(404);
    await drain();
    expect(calls).toHaveLength(0);
    expect(await sql`SELECT 1 FROM messages WHERE project_id = ${project.id}`).toHaveLength(0);
  });

  it("accepts the signed handshake event and rejects a malformed body", async () => {
    const { project } = await makeProject();
    const ch = await channel(project.id);
    const hello = JSON.stringify({ event: "webhook", timestamp: 1765360800000, message_token: 1 });
    expect(await handleViberWebhook(ch.id, hello, sign(hello))).toMatchObject({ status: 200, handled: 0 });
    expect((await handleViberWebhook(ch.id, "{oops", sign("{oops"))).status).toBe(400);
  });

  it("answers a customer once, even when Viber delivers the message twice", async () => {
    const calls = fakeViber();
    const { project } = await makeProject({ prices: [["Стрижка бороды", "3 000 ₸"]] });
    const ch = await channel(project.id);
    const raw = text(42, "Здравствуйте! Сколько стоит стрижка бороды?");
    expect(await handleViberWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 1 });
    expect(await handleViberWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 0 });
    await drain();
    const sends = calls.filter((c) => c.path === "send_message");
    expect(sends).toHaveLength(1);
    expect(sends[0].token).toBe(TOKEN);
    expect(sends[0].body).toMatchObject({ receiver: CUSTOMER, type: "text", sender: { name: "Barbershop Bot" } });
    expect(JSON.stringify(sends[0].body)).toContain("3 000 ₸");
    const [cu] = await sql`SELECT name, channel FROM customers WHERE project_id = ${project.id}`;
    expect(cu).toMatchObject({ name: "Арман", channel: "viber" });
  });
});

describe("viber message tokens (#101)", () => {
  it("answers two messages whose 64-bit tokens differ only beyond what a JavaScript number keeps", async () => {
    fakeViber();
    const { project } = await makeProject();
    const ch = await channel(project.id);
    // Written as raw text: Viber sends the token as a bare integer, and JSON.parse would round both to the same number.
    const raw = (token: string, t: string) => `{"event":"message","timestamp":1765360800000,"message_token":${token},"sender":{"id":"${CUSTOMER}","name":"Арман"},"message":{"type":"text","text":"${t}"}}`;
    const a = raw("4912661846655238145", "Сколько стоит стрижка?");
    const b = raw("4912661846655238146", "А борода?");
    expect(await handleViberWebhook(ch.id, a, sign(a))).toMatchObject({ status: 200, handled: 1 });
    expect(await handleViberWebhook(ch.id, b, sign(b))).toMatchObject({ status: 200, handled: 1 });
    expect(await handleViberWebhook(ch.id, b, sign(b))).toMatchObject({ status: 200, handled: 0 }); // a real repeat is still dropped
    const stored = await sql`SELECT external_id FROM messages WHERE project_id = ${project.id} AND external_id IS NOT NULL ORDER BY external_id`;
    expect(stored.map((m) => m.external_id)).toEqual(["4912661846655238145", "4912661846655238146"]);
  });
});

describe("viber message token text (#101)", () => {
  it("does not touch a customer's text that looks like a token", async () => {
    fakeViber();
    const { project } = await makeProject();
    const ch = await channel(project.id);
    const raw = JSON.stringify({ event: "message", timestamp: 1765360800000, sender: { id: CUSTOMER, name: "Арман" }, message: { type: "text", text: 'my "message_token":123 is odd' } }).replace('"sender"', '"message_token":7,"sender"');
    expect(await handleViberWebhook(ch.id, raw, sign(raw))).toMatchObject({ status: 200, handled: 1 });
    const [m] = await sql`SELECT content FROM messages WHERE project_id = ${project.id} AND sender = 'customer'`;
    expect(m.content).toBe('my "message_token":123 is odd');
  });
});

describe("viber messages", () => {
  const base = { event: "message", timestamp: 1765360800000, message_token: 7, sender: { id: CUSTOMER, name: "Арман" } };
  it("understands text, pictures, files and locations and ignores the rest", () => {
    expect(normalizeViberEvent({ ...base, message: { type: "text", text: "hi" } })).toMatchObject({ type: "text", content: "hi", externalMessageId: "7", channel: "viber" });
    expect(normalizeViberEvent({ ...base, message: { type: "picture", media: "https://cdn.example/p.jpg", text: "look" } })).toMatchObject({ type: "image", mediaRef: "https://cdn.example/p.jpg", content: "look" });
    expect(normalizeViberEvent({ ...base, message: { type: "file", media: "https://cdn.example/price.pdf", file_name: "price.pdf" } })).toMatchObject({ type: "file", mediaName: "price.pdf" });
    expect(normalizeViberEvent({ ...base, message: { type: "location", location: { lat: 51.1, lon: 71.4 } } })?.content).toContain("51.1");
    expect(normalizeViberEvent({ ...base, message: { type: "sticker" } })).toBeNull();
    expect(normalizeViberEvent({ ...base, message: { type: "constructor" } })).toBeNull();
    expect(normalizeViberEvent({ ...base, event: "delivered" })).toBeNull();
    expect(normalizeViberEvent({ ...base, sender: {}, message: { type: "text", text: "hi" } })).toBeNull();
    expect(normalizeViberEvent({ ...base, message_token: undefined, message: { type: "text", text: "hi" } })).toBeNull();
  });
});

describe("viber adapter", () => {
  it("splits long answers to fit Viber's limit", async () => {
    const calls = fakeViber();
    const { project } = await makeProject();
    const ch = await channel(project.id);
    await viberAdapter.sendText(ch, CUSTOMER, ("слово ".repeat(2500)).trim());
    const sends = calls.filter((c) => c.path === "send_message");
    expect(sends.length).toBeGreaterThan(1);
    for (const s of sends) expect((s.body.text as string).length).toBeLessThanOrEqual(7000);
  });

  it("flags a revoked token on the channel", async () => {
    fakeViber({ sendStatus: 2 });
    const { project } = await makeProject();
    const ch = await channel(project.id);
    await expect(viberAdapter.sendText(ch, CUSTOMER, "hello")).rejects.toThrow();
    const [row] = await sql`SELECT status, last_error FROM channels WHERE id = ${ch.id}`;
    expect(row.status).toBe("error");
  });

  it("downloads media only from public addresses", async () => {
    const { project } = await makeProject();
    const ch = await channel(project.id);
    await expect(viberAdapter.downloadMedia(ch, "http://127.0.0.1/secret.jpg")).rejects.toThrow("url_not_allowed");
    await expect(viberAdapter.downloadMedia(ch, "https://10.0.0.5/secret.jpg")).rejects.toThrow("url_not_allowed");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(Buffer.from("IMG"), { status: 200 }));
    const { buf, filename } = await viberAdapter.downloadMedia(ch, "https://203.0.113.5/files/photo.jpg?sig=1");
    expect(buf.toString()).toBe("IMG");
    expect(filename).toBe("photo.jpg");
  });
});

describe("viber connection", () => {
  it("checks the token, registers the webhook, stores the token encrypted and never shows it", async () => {
    const calls = fakeViber();
    const { project } = await makeProject();
    const info = await connectViber(project.id, TOKEN);
    expect(info).toMatchObject({ enabled: true, name: "Barbershop Bot", status: "active" });
    const hook = calls.find((c) => c.path === "set_webhook")!;
    expect(hook.body.url).toMatch(/\/api\/viber\/[0-9a-f-]{36}$/);
    expect(hook.body.event_types).toEqual(["message"]);
    const [row] = await sql`SELECT credentials_enc FROM channels WHERE project_id = ${project.id} AND type = 'viber'`;
    expect(row.credentials_enc).not.toContain(TOKEN);
    expect(JSON.stringify(await viberInfo(project.id))).not.toContain(TOKEN);
  });

  it("reports an unreachable Viber as 502, not as a rejected token (#103)", async () => {
    const { project } = await makeProject();
    setViberFetch(async () => {
      throw new Error("getaddrinfo ENOTFOUND chatapi.viber.com");
    });
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ status: 502, code: "viber_unreachable" });
    setViberFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }));
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ status: 502, code: "viber_unreachable" });
    expect(await sql`SELECT 1 FROM channels WHERE project_id = ${project.id} AND type = 'viber'`).toHaveLength(0);
    resetBreakers(); // the failures above legitimately opened the circuit for this host
    fakeViber({ badToken: true });
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ status: 400, code: "viber_rejected_token" });
  });

  it("rejects a bad token, a refused webhook and a bot used by another project", async () => {
    const { project } = await makeProject();
    fakeViber({ badToken: true });
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ code: "viber_rejected_token" });
    fakeViber({ webhookError: true });
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ code: "viber_webhook_failed" });
    expect(await sql`SELECT 1 FROM channels WHERE project_id = ${project.id} AND type = 'viber'`).toHaveLength(0);
    fakeViber();
    const other = await makeProject();
    await connectViber(other.project.id, TOKEN);
    await expect(connectViber(project.id, TOKEN)).rejects.toMatchObject({ code: "viber_already_connected_elsewhere" });
  });

  it("keeps the working connection when a reconnect with a new token fails (#101)", async () => {
    fakeViber();
    const { project } = await makeProject();
    await connectViber(project.id, TOKEN);
    const [before] = await sql`SELECT id, credentials_enc, status FROM channels WHERE project_id = ${project.id} AND type = 'viber'`;
    fakeViber({ webhookError: true });
    const other = `${"d".repeat(16)}-${"e".repeat(16)}-${"f".repeat(16)}`;
    await expect(connectViber(project.id, other)).rejects.toMatchObject({ code: "viber_webhook_failed" });
    const [after] = await sql`SELECT id, credentials_enc, status FROM channels WHERE project_id = ${project.id} AND type = 'viber'`;
    expect(after).toEqual(before);
  });

  it("reports health, and removes the channel and its webhook on disconnect", async () => {
    const calls = fakeViber();
    const { project } = await makeProject();
    await connectViber(project.id, TOKEN);
    expect(await viberHealth(project.id)).toMatchObject({ ok: true });
    fakeViber({ badToken: true });
    expect(await viberHealth(project.id)).toMatchObject({ ok: false });
    const calls2 = fakeViber();
    await disconnectViber(project.id);
    expect(calls2.find((c) => c.path === "set_webhook")?.body.url).toBe("");
    expect(await viberInfo(project.id)).toEqual({ enabled: false });
    expect(calls.length).toBeGreaterThan(0);
  });
});
