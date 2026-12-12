import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { decrypt } from "@/server/crypto";
import { airtableInfo, checkAirtable, connectAirtable, disconnectAirtable, queueAirtableSync, recordFields, resyncAirtable, setAirtableFetch, syncLeadToAirtable } from "@/server/integrations/airtable";
import { leadChanged } from "@/server/integrations";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setAirtableFetch(null));

// Fixtures are built at runtime so no token-shaped literal sits in the repository (gitleaks).
const TOKEN = `pat${"x".repeat(14)}.${"y".repeat(40)}`;
const BASE = `app${"A".repeat(14)}`;
const TABLE = "Leads";

interface Rec {
  id: string;
  fields: Record<string, string>;
}

/** A small fake of the Airtable REST API: one table, records in memory, the real status codes for the common mistakes. */
function fakeAirtable(opts: { token?: string; base?: string; table?: string; missingField?: boolean; status?: number } = {}) {
  const records = new Map<string, Rec>();
  const calls: { method: string; url: string; auth: string | null; body: { records?: { fields: Record<string, string> }[]; fields?: Record<string, string>; typecast?: boolean } | null }[] = [];
  let n = 0;
  setAirtableFetch(async (url, init) => {
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method, url, auth: headers.get("authorization"), body });
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (opts.status) return json(opts.status, { error: { type: "SERVER" } });
    if (headers.get("authorization") !== `Bearer ${opts.token ?? TOKEN}`) return json(401, { error: { type: "AUTHENTICATION_REQUIRED" } });
    const u = new URL(url);
    const [, , base, table, rec] = u.pathname.split("/");
    if (base !== (opts.base ?? BASE)) return json(403, { error: { type: "INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND" } });
    if (decodeURIComponent(table) !== (opts.table ?? TABLE)) return json(404, { error: { type: "TABLE_NOT_FOUND" } });
    if (method === "GET") return json(200, { records: [...records.values()].slice(0, 1) });
    if (opts.missingField) return json(422, { error: { type: "UNKNOWN_FIELD_NAME", message: "Unknown field name" } });
    if (method === "POST") {
      const created = body.records.map((r: { fields: Rec["fields"] }) => ({ id: `rec${String(++n).padStart(14, "0")}`, fields: r.fields }));
      for (const r of created) records.set(r.id, r);
      return json(200, { records: created });
    }
    const existing = records.get(rec);
    if (!existing) return json(404, { error: { type: "NOT_FOUND" } });
    existing.fields = { ...existing.fields, ...body.fields };
    return json(200, existing);
  });
  return { records, calls };
}

async function addLead(projectId: string, v: { name?: string; phone?: string; request?: string; test?: boolean } = {}) {
  const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${`ext${Date.now()}${Math.floor(performance.now() * 1000)}`}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${!!v.test}) RETURNING id`;
  const [l] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request)
    VALUES (${projectId}, ${cv.id}, ${cu.id}, ${v.name ?? "Арман"}, ${v.phone ?? "+77023367482"}, ${v.request ?? "Стрижка"}) RETURNING id`;
  return l.id as string;
}

const connect = (projectId: string) => connectAirtable(projectId, { baseId: BASE, table: TABLE, token: TOKEN });

describe("connecting airtable", () => {
  it("checks the token, base and table before saving, and stores the token encrypted", async () => {
    const { project } = await makeProject();
    const a = fakeAirtable();
    expect(await connect(project.id)).toMatchObject({ enabled: true, base_id: BASE, table_name: TABLE, last_error: null });
    expect(a.calls[0]).toMatchObject({ method: "GET", auth: `Bearer ${TOKEN}` });
    const [row] = await sql`SELECT token_enc FROM airtable WHERE project_id = ${project.id}`;
    expect(row.token_enc).toMatch(/^v1\./);
    expect(row.token_enc).not.toContain(TOKEN);
    expect(decrypt(row.token_enc)).toBe(TOKEN);
    expect(JSON.stringify(await airtableInfo(project.id))).not.toContain(TOKEN);
  });

  it("explains the common mistakes and saves nothing", async () => {
    const { project } = await makeProject();
    await expect(connectAirtable(project.id, { baseId: "not-a-base", table: TABLE, token: TOKEN })).rejects.toMatchObject({ code: "airtable_bad_base" });
    fakeAirtable({ token: "another-token" });
    await expect(connect(project.id)).rejects.toMatchObject({ status: 400, code: "airtable_bad_token" });
    fakeAirtable({ base: `app${"B".repeat(14)}` });
    await expect(connect(project.id)).rejects.toMatchObject({ code: "airtable_forbidden" });
    fakeAirtable({ table: "Other" });
    await expect(connect(project.id)).rejects.toMatchObject({ code: "airtable_not_found" });
    fakeAirtable({ status: 429 });
    await expect(connect(project.id)).rejects.toMatchObject({ code: "airtable_rate_limited" });
    expect(await airtableInfo(project.id)).toEqual({ enabled: false });
  });
});

describe("sending leads to airtable", () => {
  it("creates one record per lead and updates the same record when the lead changes", async () => {
    const { project } = await makeProject();
    const a = fakeAirtable();
    await connect(project.id);
    const id = await addLead(project.id);
    await syncLeadToAirtable({ projectId: project.id, leadId: id });
    expect(a.records.size).toBe(1);
    const rec = [...a.records.values()][0];
    expect(rec.fields).toMatchObject({ Name: "Арман", Phone: "+77023367482", Request: "Стрижка", Channel: "Telegram" });
    expect(a.calls.find((c) => c.method === "POST")?.body?.typecast).toBe(true);

    await sql`UPDATE leads SET name = 'Арман Муратов', status = 'won' WHERE id = ${id}`;
    await syncLeadToAirtable({ projectId: project.id, leadId: id });
    expect(a.records.size).toBe(1);
    expect([...a.records.values()][0].fields).toMatchObject({ Name: "Арман Муратов" });
    expect(await airtableInfo(project.id)).toMatchObject({ synced_count: 2, last_error: null });
  });

  it("creates the record again when it was deleted in Airtable", async () => {
    const { project } = await makeProject();
    const a = fakeAirtable();
    await connect(project.id);
    const id = await addLead(project.id);
    await syncLeadToAirtable({ projectId: project.id, leadId: id });
    a.records.clear();
    await syncLeadToAirtable({ projectId: project.id, leadId: id });
    expect(a.records.size).toBe(1);
    expect(await sql`SELECT 1 FROM airtable_links WHERE lead_id = ${id}`).toHaveLength(1);
  });

  it("skips test-chat leads and does nothing while not connected", async () => {
    const { project } = await makeProject();
    const test = await addLead(project.id, { test: true });
    await queueAirtableSync(project.id, test);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'airtable.sync'`).toHaveLength(0);
    const a = fakeAirtable();
    await connect(project.id);
    await syncLeadToAirtable({ projectId: project.id, leadId: test });
    expect(a.records.size).toBe(0);
  });

  it("keeps the error visible and retries when Airtable fails, then recovers", async () => {
    const { project } = await makeProject();
    fakeAirtable();
    await connect(project.id);
    const id = await addLead(project.id);
    fakeAirtable({ missingField: true });
    await expect(syncLeadToAirtable({ projectId: project.id, leadId: id })).rejects.toThrow("airtable_missing_field");
    expect(await airtableInfo(project.id)).toMatchObject({ last_error: "airtable_missing_field" });
    const ok = fakeAirtable();
    await syncLeadToAirtable({ projectId: project.id, leadId: id });
    expect(ok.records.size).toBe(1);
    expect(await airtableInfo(project.id)).toMatchObject({ last_error: null });
  });

  it("a real customer chat ends up as a record", async () => {
    captureTelegram();
    const { project, channel } = await makeProject();
    const a = fakeAirtable();
    await connect(project.id);
    await drain();
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(990001, "Меня зовут Айгерим, мой номер +7 701 234 56 78"));
    await drain();
    expect(a.records.size).toBe(1);
    expect([...a.records.values()][0].fields).toMatchObject({ Name: "Айгерим", Phone: "+77012345678", Channel: "Telegram" });
  });

  it("resend updates records instead of duplicating them, then disconnect removes the settings", async () => {
    const { project } = await makeProject();
    const a = fakeAirtable();
    const id = await addLead(project.id);
    await connect(project.id);
    await drain();
    await resyncAirtable(project.id);
    await leadChanged(project.id, id);
    await drain();
    expect(a.records.size).toBe(1);
    expect(await checkAirtable(project.id)).toEqual({ ok: true, error: null });
    await disconnectAirtable(project.id);
    expect(await airtableInfo(project.id)).toEqual({ enabled: false });
    await expect(checkAirtable(project.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("record fields", () => {
  it("uses the owner's language for the status and flat text for details", () => {
    const f = recordFields({ id: "1", name: null, phone: null, request: null, status: "won", fields: { service: "Стрижка", date: "2026-12-14" }, channel: "web" }, "ru");
    expect(f.Status).toBe("Успешно");
    expect(f.Channel).toBe("Website");
    expect(f.Details).toBe("service: Стрижка; date: 2026-12-14");
    expect(f.Name).toBe("");
  });
});
