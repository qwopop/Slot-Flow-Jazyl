/**
 * Adversarial suite (issue #16): behaves like an attacker against the real handlers.
 * Every test asserts the attack FAILS. A test that exposes a hole is turned into its own bug issue first.
 */
import { createHmac } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as adminGet, PATCH as adminPatch, POST as adminPost, DELETE as adminDelete } from "@/app/api/admin/[...path]/route";
import { GET as v1Get } from "@/app/api/v1/[...path]/route";
import { POST as tgPost } from "@/app/api/telegram/[channelId]/route";
import { POST as waPost } from "@/app/api/whatsapp/[channelId]/route";
import { GET as widgetGet, POST as widgetPost } from "@/app/api/widget/[key]/route";
import { ADMIN_ROUTE_KEYS } from "@/server/admin-api";
import { closeSql, sql } from "@/server/db";
import { reserveReply } from "@/server/engine/usage";
import { getProject } from "@/server/projects";
import { rateLimit } from "@/server/ratelimit";
import { captureTelegram, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

const admin = (method: "GET" | "POST" | "PATCH" | "DELETE", path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) => {
  const h: Record<string, string> = { "content-type": "application/json", ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  const req = new Request(`http://x/api/admin/${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const ctx = { params: Promise.resolve({ path: path.split("?")[0].split("/") }) };
  const fn = { GET: adminGet, POST: adminPost, PATCH: adminPatch, DELETE: adminDelete }[method];
  return fn(req, ctx);
};

/** Two businesses, B owns one of everything an owner route can address by id. */
async function twoTenants() {
  captureTelegram();
  const a = await makeProject();
  const b = await makeProject();
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id, name) VALUES (${b.project.id}, 'telegram', 'victim', 'Victim') RETURNING id`;
  const [conv] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${b.project.id}, ${cu.id}, 'telegram') RETURNING id`;
  const [msg] = await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, content) VALUES (${b.project.id}, ${conv.id}, 'out', 'bot', 'secret reply') RETURNING id`;
  const [lead] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request) VALUES (${b.project.id}, ${conv.id}, ${cu.id}, 'Victim', '+77000000000', 'secret') RETURNING id`;
  const [booking] = await sql`INSERT INTO bookings (project_id, conversation_id, customer_id, starts_at, ends_at) VALUES (${b.project.id}, ${conv.id}, ${cu.id}, now() + interval '2 days', now() + interval '2 days 1 hour') RETURNING id`;
  const [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, status, raw_text) VALUES (${b.project.id}, 'text', 'Private', 'ready', 'private') RETURNING id`;
  const [dest] = await sql`INSERT INTO notification_destinations (project_id, chat_id, title) VALUES (${b.project.id}, '999', 'Boss') RETURNING id`;
  const [unans] = await sql`INSERT INTO unanswered_questions (project_id, question) VALUES (${b.project.id}, 'private question') RETURNING id`;
  const [tool] = await sql`INSERT INTO custom_tools (project_id, name, description, url) VALUES (${b.project.id}, 'stock_tool', 'd', 'https://example.com') RETURNING id`;
  const [hook] = await sql`INSERT INTO webhooks (project_id, url, secret) VALUES (${b.project.id}, 'https://example.com/h', 's') RETURNING id`;
  const [fu] = await sql`INSERT INTO followup_jobs (project_id, conversation_id, step, run_at) VALUES (${b.project.id}, ${conv.id}, 0, now() + interval '1 day') RETURNING id`;
  return { a, b, followup: fu.id as string, ids: { conv: conv.id, msg: msg.id, lead: lead.id, booking: booking.id, doc: doc.id, dest: dest.id, unans: unans.id, tool: tool.id, hook: hook.id } as Record<string, string> };
}

describe("tenant isolation (IDOR)", () => {
  it("tenant A cannot read or change anything of tenant B through any route that takes an id", async () => {
    const { a, ids, followup } = await twoTenants();
    const attacks: [string, string, string, unknown?][] = [
      ["GET", `conversations/${ids.conv}`, "conv"],
      ["POST", `conversations/${ids.conv}/takeover`, "conv", {}],
      ["POST", `conversations/${ids.conv}/return`, "conv", {}],
      ["POST", `conversations/${ids.conv}/send`, "conv", { text: "hacked" }],
      ["GET", `messages/${ids.msg}/trace`, "msg"],
      ["PATCH", `leads/${ids.lead}`, "lead", { status: "won", name: "Hacked" }],
      ["PATCH", `bookings/${ids.booking}`, "booking", { status: "cancelled" }],
      ["DELETE", `knowledge/${ids.doc}`, "doc"],
      ["POST", `knowledge/${ids.doc}/reindex`, "doc", {}],
      ["DELETE", `notifications/destinations/${ids.dest}`, "dest"],
      ["PATCH", `unanswered/${ids.unans}`, "unans", { resolved: true }],
      ["DELETE", `integrations/tools/${ids.tool}`, "tool"],
      ["DELETE", `integrations/webhooks/${ids.hook}`, "hook"],
    ];
    // every route in the table that has an :id must be attacked here, so a new route cannot be forgotten
    const idRoutes = ADMIN_ROUTE_KEYS.filter((k) => k.includes(":id")).map((k) => k.replace(/:id/g, "ID"));
    const covered = attacks.map(([m, p]) => `${m} ${p.replace(/[0-9a-f-]{36}/g, "ID")}`);
    expect(covered.sort()).toEqual(idRoutes.sort());

    for (const [method, path, , body] of attacks) {
      const res = await admin(method as "GET", path, a.token, body);
      expect(res.status, `${method} ${path}`).toBeLessThan(500);
      // Writes are scoped by project and may answer ok without touching anything; the data checks below prove nothing changed.
      if (method === "GET") expect(res.status, `${method} ${path} must not succeed across tenants`).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(await res.json()), `${method} ${path} leaked data`).not.toMatch(/secret reply|Victim|private|Boss/);
    }
    // nothing of B changed
    const [lead] = await sql`SELECT name, status FROM leads WHERE id = ${ids.lead}`;
    expect(lead).toMatchObject({ name: "Victim", status: "new" });
    const [bk] = await sql`SELECT status FROM bookings WHERE id = ${ids.booking}`;
    expect(bk.status).toBe("confirmed");
    for (const [table, id] of [["knowledge_documents", ids.doc], ["notification_destinations", ids.dest], ["custom_tools", ids.tool], ["webhooks", ids.hook]] as const) {
      const [{ n }] = await sql`SELECT count(*)::int AS n FROM ${sql(table)} WHERE id = ${id}`;
      expect(n, `${table} row was deleted`).toBe(1);
    }
    const [u] = await sql`SELECT resolved FROM unanswered_questions WHERE id = ${ids.unans}`;
    expect(u.resolved).toBe(false);
    const [conv] = await sql`SELECT mode, last_answered_in_at FROM conversations WHERE id = ${ids.conv}`;
    expect(conv.mode).toBe("ai");
    expect(conv.last_answered_in_at).toBeNull();
    const [fu] = await sql`SELECT status FROM followup_jobs WHERE id = ${followup}`;
    expect(fu.status, "another tenant cancelled this follow-up").toBe("scheduled");
    const [{ n: msgs }] = await sql`SELECT count(*)::int AS n FROM messages WHERE conversation_id = ${ids.conv}`;
    expect(msgs).toBe(1);
  });

  it("list endpoints only ever return the caller's own rows", async () => {
    const { a } = await twoTenants();
    for (const path of ["conversations", "leads", "bookings", "bookings/log", "knowledge", "notifications", "unanswered", "integrations", "project"]) {
      const body = JSON.stringify(await (await admin("GET", path, a.token)).json());
      expect(body, path).not.toMatch(/Victim|secret reply|private question|Private/);
    }
  });
});

describe("authentication", () => {
  it("rejects missing, malformed, forged and other-format tokens on the dashboard and the public REST API", async () => {
    const { a } = await twoTenants();
    const bad = [null, "", "x", "null", "undefined", "' OR '1'='1", "a".repeat(5000), a.token.slice(0, -1), a.token + "0", a.token.toUpperCase()];
    for (const t of bad) {
      const res = await admin("GET", "project", t);
      expect(res.status, `token ${String(t).slice(0, 20)}`).toBe(401);
    }
    const via = await v1Get(new Request("http://x/api/v1/project", { headers: { authorization: "Bearer ' OR 1=1 --" } }), { params: Promise.resolve({ path: ["project"] }) } as never);
    expect(via.status).toBe(401);
  });

  it("does not accept the token in the URL, and the hash is not usable as a token", async () => {
    const { a } = await twoTenants();
    const res = await adminGet(new Request(`http://x/api/admin/project?token=${a.token}&admin_token=${a.token}`), { params: Promise.resolve({ path: ["project"] }) });
    expect(res.status).toBe(401);
    const [row] = await sql`SELECT admin_token_hash FROM projects WHERE id = ${a.project.id}`;
    expect((await admin("GET", "project", row.admin_token_hash as string)).status).toBe(401);
  });

  it("a rotated token stops working immediately", async () => {
    const { a } = await twoTenants();
    const rotated = await (await admin("POST", "token/rotate", a.token, {})).json();
    expect(rotated.token).toBeTruthy();
    expect((await admin("GET", "project", a.token)).status).toBe(401);
    expect((await admin("GET", "project", rotated.token)).status).toBe(200);
  });

  it("the token is never stored or returned in clear text", async () => {
    const { a } = await twoTenants();
    const [row] = await sql`SELECT * FROM projects WHERE id = ${a.project.id}`;
    expect(JSON.stringify(row)).not.toContain(a.token);
    expect(JSON.stringify(await (await admin("GET", "project", a.token)).json())).not.toContain(a.token);
  });
});

describe("injection", () => {
  const SQLI = ["' OR 1=1 --", "'; DROP TABLE projects; --", "\" OR \"\"=\"", "1; SELECT pg_sleep(5)", "%' UNION SELECT admin_token_hash FROM projects --"];

  it("SQL injection through query parameters and bodies is inert", async () => {
    const { a, b } = await twoTenants();
    for (const p of SQLI) {
      for (const path of [`conversations?q=${encodeURIComponent(p)}`, `conversations?filter=${encodeURIComponent(p)}`, `analytics?days=${encodeURIComponent(p)}`]) {
        const res = await admin("GET", path, a.token);
        expect(res.status, path).toBeLessThan(500);
        expect(JSON.stringify(await res.json())).not.toMatch(/Victim|admin_token_hash/);
      }
      const res = await admin("PATCH", "project", a.token, { name: p, description: p });
      expect(res.status).toBeLessThan(500);
    }
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM projects`;
    expect(n).toBe(2);
    const [bp] = await sql`SELECT name FROM projects WHERE id = ${b.project.id}`;
    expect(bp.name).toBe("Smile Dental");
  });

  it("SQL injection and script payloads through the public widget are stored as plain text", async () => {
    const { a } = await twoTenants();
    await sql`INSERT INTO channels (project_id, type, public_key, status, config) VALUES (${a.project.id}, 'web', 'redteamkey1234', 'active', '{}'::jsonb)`;
    const session = "s".repeat(24);
    for (const text of ["'; DROP TABLE messages; --", "<script>alert(document.cookie)</script>", "<img src=x onerror=alert(1)>", "{{7*7}}", "\u0000null byte"]) {
      const res = await widgetPost(new Request("http://x/api/widget/redteamkey1234", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session, text }) }), { params: Promise.resolve({ key: "redteamkey1234" }) });
      expect(res.status, text).toBeLessThan(500);
    }
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM messages`;
    expect(n).toBeGreaterThan(0); // the table still exists
    const res = await widgetGet(new Request(`http://x/api/widget/redteamkey1234?session=${session}`), { params: Promise.resolve({ key: "redteamkey1234" }) });
    expect(res.headers.get("content-type")).toMatch(/application\/json/); // never served as HTML
  });

  it("a NUL character arriving through any channel is stripped instead of crashing delivery (#20)", async () => {
    const { a } = await twoTenants();
    const res = await tgPost(new Request(`http://x/api/telegram/${a.channel.id}`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "whsecret" }, body: JSON.stringify(tgUpdate(4242, "hel\u0000lo", { from: { id: 4242, first_name: "Ev\u0000il" } })) }), { params: Promise.resolve({ channelId: a.channel.id }) });
    expect(res.status).toBe(200);
    const [m] = await sql`SELECT content FROM messages WHERE project_id = ${a.project.id} AND direction = 'in'`;
    expect(m.content).toBe("hello");
  });

  it("the widget rejects oversize, malformed and guessed input", async () => {
    const { a } = await twoTenants();
    await sql`INSERT INTO channels (project_id, type, public_key, status, config) VALUES (${a.project.id}, 'web', 'redteamkey1234', 'active', '{}'::jsonb)`;
    const post = (key: string, body: unknown) => widgetPost(new Request(`http://x/api/widget/${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ key }) });
    expect((await post("redteamkey1234", { session: "s".repeat(24), text: "x".repeat(1001) })).status).toBe(400);
    expect((await post("redteamkey1234", { session: "../../etc/passwd", text: "hi" })).status).toBe(400);
    expect((await post("redteamkey1234", "not json")).status).toBe(400);
    expect((await post("redteamkey1234", { session: "s".repeat(24), text: "a\u0000b" })).status).toBe(400);
    expect((await post("nonexistentkey1", { session: "s".repeat(24), text: "hi" })).status).toBe(404);
    expect((await post("' OR 1=1", { session: "s".repeat(24), text: "hi" })).status).toBe(404);
  });
});

describe("webhook forgery", () => {
  it("Telegram: a wrong or missing secret is refused and nothing is stored", async () => {
    const { a } = await twoTenants();
    for (const secret of [null, "", "wrong", "whsecre", "WHSECRET"]) {
      const res = await tgPost(new Request(`http://x/api/telegram/${a.channel.id}`, { method: "POST", headers: { "content-type": "application/json", ...(secret === null ? {} : { "x-telegram-bot-api-secret-token": secret }) }, body: JSON.stringify(tgUpdate(1, "hi")) }), { params: Promise.resolve({ channelId: a.channel.id }) });
      expect(res.status, String(secret)).toBe(401);
    }
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM messages WHERE project_id = ${a.project.id}`;
    expect(n).toBe(0);
  });

  it("a Telegram secret of one bot does not open another bot's webhook", async () => {
    const { a, b } = await twoTenants();
    await sql`UPDATE channels SET webhook_secret = 'secret-of-b' WHERE id = ${b.channel.id}`;
    const res = await tgPost(new Request(`http://x/api/telegram/${a.channel.id}`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "secret-of-b" }, body: JSON.stringify(tgUpdate(1, "hi")) }), { params: Promise.resolve({ channelId: a.channel.id }) });
    expect(res.status).toBe(401);
  });

  it("WhatsApp/Meta: unsigned, wrongly signed and replayed-with-tampering bodies are refused", async () => {
    const { a } = await twoTenants();
    const { encrypt } = await import("@/server/crypto");
    const [wa] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_name, external_id, webhook_secret)
      VALUES (${a.project.id}, 'whatsapp', ${encrypt(JSON.stringify({ token: "t", appSecret: "real-app-secret" }))}, '+7700', 'phone1', 'verify') RETURNING id`;
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ id: "m1", from: "7701", type: "text", text: { body: "hi" }, timestamp: "1" }], contacts: [{ wa_id: "7701", profile: { name: "X" } }] } }] }] });
    const sign = (secret: string, b: string) => "sha256=" + createHmac("sha256", secret).update(b).digest("hex");
    const send = (sig: string | null, b: string) => waPost(new Request(`http://x/api/whatsapp/${wa.id}`, { method: "POST", headers: sig ? { "x-hub-signature-256": sig } : {}, body: b }), { params: Promise.resolve({ channelId: wa.id as string }) });
    for (const sig of [null, "", "sha256=", "sha256=00", sign("wrong-secret", body)]) {
      expect((await send(sig, body)).status, String(sig)).toBeGreaterThanOrEqual(400);
    }
    expect((await send(sign("real-app-secret", body), body + " ")).status).toBeGreaterThanOrEqual(400); // body changed after signing
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM messages WHERE project_id = ${a.project.id}`;
    expect(n).toBe(0);
  });
});

describe("rate limits and races", () => {
  it("behind our own proxy a client cannot dodge a per-IP limit by inventing X-Forwarded-For entries (#21)", async () => {
    const { clientIp } = await import("@/server/http");
    const req = (xff: string) => new Request("http://x/", { headers: { "x-forwarded-for": xff } });
    process.env.TRUSTED_PROXY_HOPS = "1";
    try {
      // the proxy appends the real peer address on the right; whatever the client put on the left is ignored
      expect(clientIp(req("1.1.1.1, 2.2.2.2, 198.51.100.7"))).toBe("198.51.100.7");
      expect(clientIp(req("9.9.9.9, 198.51.100.7"))).toBe("198.51.100.7");
      expect(clientIp(req("198.51.100.7"))).toBe("198.51.100.7");
      process.env.TRUSTED_PROXY_HOPS = "2";
      expect(clientIp(req("1.1.1.1, 198.51.100.7, 10.0.0.5"))).toBe("198.51.100.7");
    } finally {
      delete process.env.TRUSTED_PROXY_HOPS;
    }
    expect(clientIp(req("1.1.1.1, 2.2.2.2"))).toBe("1.1.1.1"); // unchanged default
  });

  it("the limiter counts atomically: 50 parallel requests never exceed the limit", async () => {
    const results = await Promise.all(Array.from({ length: 50 }, () => rateLimit("redteam:parallel", 10, 60)));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
  });

  it("the daily AI quota cannot be overdrawn by simultaneous messages", async () => {
    process.env.DAILY_AI_REPLY_QUOTA = "3";
    try {
      const { a } = await twoTenants();
      const p = (await getProject(a.project.id))!;
      const granted = await Promise.all(Array.from({ length: 20 }, () => reserveReply(p)));
      expect(granted.filter(Boolean)).toHaveLength(3);
      const [u] = await sql`SELECT ai_replies FROM usage_counters WHERE project_id = ${p.id}`;
      expect(u.ai_replies).toBe(3);
    } finally {
      delete process.env.DAILY_AI_REPLY_QUOTA;
    }
  });

  it("public bot creation refuses a missing or forged CAPTCHA and creates nothing", async () => {
    const { POST } = await import("@/app/api/projects/route");
    const before = (await sql`SELECT count(*)::int AS n FROM projects`)[0].n;
    for (const captcha of ["x", "0.0.0", "pow:1:2:3", "' OR 1=1", "a".repeat(3000)]) {
      const res = await POST(new Request("http://x/api/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ description: "A barbershop in Almaty", locale: "en", captcha }) }));
      expect(res.status, captcha.slice(0, 12)).toBe(400);
    }
    expect((await sql`SELECT count(*)::int AS n FROM projects`)[0].n).toBe(before);
  });
});
