/* eslint-disable @typescript-eslint/no-explicit-any -- the fake Bitrix24 handles arbitrary JSON */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { dispatchAdmin } from "@/server/admin-api";
import { closeSql, sql } from "@/server/db";
import { bitrixInfo, checkBitrix, connectBitrix, disconnectBitrix, normalizeBitrixWebhook, resyncBitrix, saveBitrixSettings, setBitrixFetch, syncLeadToBitrix } from "@/server/integrations/bitrix24";
import { leadChanged } from "@/server/integrations";
import { getProject } from "@/server/projects";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setBitrixFetch(null));

const HOOK = "https://mybiz.bitrix24.ru/rest/1/abcd1234efgh5678/";

/** A small pretend Bitrix24 (classic CRM with leads and deals): keeps records, replies the way the REST API does. */
function fakeBitrix(opts: { code?: string; error?: { status?: number; body: any } } = {}) {
  const code = opts.code ?? "abcd1234efgh5678";
  const calls: { method: string; body: any }[] = [];
  const leads = new Map<number, any>();
  const deals = new Map<number, any>();
  const contacts = new Map<number, any>();
  let id = 100;
  let phoneSeq = 0;
  const withPhoneIds = (f: any) => (f.PHONE ? { ...f, PHONE: f.PHONE.map((p: any) => ({ ID: p.ID ?? `p${++phoneSeq}`, ...p })) } : f);
  const reply = (result: unknown) => new Response(JSON.stringify({ result, time: {} }), { status: 200 });
  const status = (id: string, name: string, sort: number, sem?: string) => ({ STATUS_ID: id, NAME: name, SORT: String(sort), SEMANTICS: sem ?? null });
  setBitrixFetch(async (url, init) => {
    const u = new URL(url);
    const method = u.pathname.split("/").pop()!.replace(/\.json$/, "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method, body });
    if (u.hostname !== "mybiz.bitrix24.ru") throw new Error(`getaddrinfo ENOTFOUND ${u.hostname}`);
    if (!u.pathname.startsWith(`/rest/1/${code}/`)) return new Response(JSON.stringify({ error: "INVALID_CREDENTIALS", error_description: "Invalid request credentials" }), { status: 401 });
    if (opts.error) return new Response(JSON.stringify(opts.error.body), { status: opts.error.status ?? 200 });
    switch (method) {
      case "profile":
        return reply({ ID: "1", NAME: "Owner" });
      case "crm.status.list": {
        const e = body.filter?.ENTITY_ID;
        if (e === "STATUS") return reply([status("NEW", "Unassigned", 10, "P"), status("IN_PROCESS", "In progress", 20, "P"), status("PROCESSED", "Processed", 30, "P"), status("CONVERTED", "Converted", 40, "S"), status("JUNK", "Junk", 50, "F")]);
        if (e === "DEAL_STAGE") return reply([status("NEW", "New", 10), status("PREPARATION", "Preparation", 20), status("WON", "Deal won", 30, "S"), status("LOSE", "Deal lost", 40, "F")]);
        if (e === "DEAL_STAGE_2") return reply([status("C2:NEW", "Start", 10), status("C2:WON", "Won", 20, "S"), status("C2:LOSE", "Lost", 30, "F")]);
        return reply([]);
      }
      case "crm.dealcategory.list":
        return reply([{ ID: "2", NAME: "Online sales" }]);
      case "crm.lead.add":
        leads.set(++id, withPhoneIds(body.fields));
        return reply(id);
      case "crm.deal.add":
        deals.set(++id, body.fields);
        return reply(id);
      case "crm.contact.add":
        contacts.set(++id, withPhoneIds(body.fields));
        return reply(id);
      case "crm.lead.get":
      case "crm.contact.get": {
        const store = method === "crm.lead.get" ? leads : contacts;
        return store.has(body.id) ? reply(store.get(body.id)) : new Response(JSON.stringify({ error: "", error_description: "Not found" }), { status: 400 });
      }
      case "crm.lead.update":
      case "crm.deal.update":
      case "crm.contact.update": {
        const store = method === "crm.lead.update" ? leads : method === "crm.deal.update" ? deals : contacts;
        if (!store.has(body.id)) return new Response(JSON.stringify({ error: "", error_description: "Not found" }), { status: 400 });
        store.set(body.id, { ...store.get(body.id), ...withPhoneIds(body.fields) });
        return reply(true);
      }
    }
    return new Response(JSON.stringify({ error: "ERROR_METHOD_NOT_FOUND", error_description: method }), { status: 404 });
  });
  return { calls, leads, deals, contacts };
}

async function addLead(projectId: string, v: { name?: string; phone?: string; request?: string; test?: boolean; customer?: string } = {}) {
  const customer = v.customer ?? `ext${Math.random()}`;
  const found = await sql`SELECT id FROM customers WHERE project_id = ${projectId} AND external_id = ${customer}`;
  const [cu] = found.length ? found : await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${customer}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${!!v.test}) ON CONFLICT (project_id, customer_id) DO UPDATE SET channel = 'telegram' RETURNING id`;
  const [l] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, fields)
    VALUES (${projectId}, ${cv.id}, ${cu.id}, ${v.name ?? "Арман Муратов"}, ${v.phone ?? "+77023367482"}, ${v.request ?? "Стрижка бороды"}, '{"service":"Борода"}'::jsonb) RETURNING id`;
  return l.id as string;
}

describe("Bitrix24 webhook address check", () => {
  it("accepts only cloud Bitrix24 inbound-webhook addresses", () => {
    expect(normalizeBitrixWebhook(HOOK)).toEqual({ url: HOOK, host: "mybiz.bitrix24.ru" });
    expect(normalizeBitrixWebhook(" https://MyBiz.bitrix24.kz/rest/12/abcd1234efgh5678 ")?.url).toBe("https://mybiz.bitrix24.kz/rest/12/abcd1234efgh5678/");
    expect(normalizeBitrixWebhook("https://mybiz.bitrix24.com.br/rest/1/abcd1234efgh5678/")).not.toBeNull();
    // Bitrix24 shows an example call ("…/rest/1/code/profile/"): pasting that works too
    expect(normalizeBitrixWebhook("https://mybiz.bitrix24.ru/rest/1/abcd1234efgh5678/profile/")?.url).toBe(HOOK);
    for (const bad of ["", "mybiz.bitrix24.ru", "http://mybiz.bitrix24.ru/rest/1/abcd1234efgh5678/", "https://evil.example.com/rest/1/abcd1234efgh5678/", "https://mybiz.bitrix24.ru.evil.com/rest/1/abcd1234efgh5678/", "https://mybiz.bitrix24.ru/rest/1/short/", "https://mybiz.bitrix24.ru/rest/abcd1234efgh5678/", "https://mybiz.bitrix24.ru/", "https://u:p@mybiz.bitrix24.ru/rest/1/abcd1234efgh5678/", "https://mybiz.bitrix24.ru:8443/rest/1/abcd1234efgh5678/", "https://mybiz.bitrix24.ru/rest/1/abcd1234efgh5678/?x=1", "https://bitrix24.ru/rest/1/abcd1234efgh5678/"]) expect(normalizeBitrixWebhook(bad), bad).toBeNull();
  });
});

describe("connecting Bitrix24", () => {
  it("proves the webhook and CRM permission, picks sensible stages, stores the webhook encrypted, and sends existing leads", async () => {
    const { project } = await makeProject();
    await addLead(project.id);
    await addLead(project.id, { name: "Test", test: true });
    const g = fakeBitrix();
    const info: any = await connectBitrix(project.id, HOOK, "lead");
    expect(info).toMatchObject({ enabled: true, host: "mybiz.bitrix24.ru", entity: "lead", pipeline_id: "" });
    expect(info.status_map).toEqual({ new: "NEW", in_progress: "IN_PROCESS", won: "CONVERTED", lost: "JUNK" });
    expect(info.pipelines[0].stages.map((s: any) => s.name)).toEqual(["Unassigned", "In progress", "Processed", "Converted", "Junk"]);
    const [row] = await sql`SELECT webhook_enc FROM bitrix24 WHERE project_id = ${project.id}`;
    expect(row.webhook_enc).not.toContain("abcd1234efgh5678");
    expect(JSON.stringify(info)).not.toContain("abcd1234efgh5678");
    await drain();
    expect(g.leads.size).toBe(1); // the test-chat lead is skipped
    const lead = [...g.leads.values()][0];
    expect(lead).toMatchObject({ TITLE: "Арман Муратов — Стрижка бороды", NAME: "Арман Муратов", STATUS_ID: "NEW", SOURCE_DESCRIPTION: "SlotFlow" });
    expect(lead.PHONE).toMatchObject([{ VALUE: "+77023367482", VALUE_TYPE: "WORK" }]);
    expect(lead.COMMENTS).toContain("Стрижка бороды");
    expect(lead.COMMENTS).toContain("Telegram");
  });

  it("explains a wrong code, missing CRM permission, a wrong address and an unreachable account", async () => {
    const { project } = await makeProject();
    fakeBitrix({ code: "anotherCode123456" });
    await expect(connectBitrix(project.id, HOOK, "lead")).rejects.toMatchObject({ status: 400, code: "bitrix_bad_webhook" });
    await expect(connectBitrix(project.id, "https://evil.example.com/rest/1/abcd1234efgh5678/", "lead")).rejects.toMatchObject({ code: "bitrix_bad_url" });
    fakeBitrix({ error: { status: 403, body: { error: "INSUFFICIENT_SCOPE", error_description: "The request requires higher privileges" } } });
    await expect(connectBitrix(project.id, HOOK, "lead")).rejects.toMatchObject({ code: "bitrix_forbidden" });
    fakeBitrix({ error: { body: { error: "QUERY_LIMIT_EXCEEDED", error_description: "Too many requests" } } });
    await expect(connectBitrix(project.id, HOOK, "lead")).rejects.toMatchObject({ code: "bitrix_rate_limited" });
    setBitrixFetch(async () => new Response("<html>login</html>", { status: 200 }));
    await expect(connectBitrix(project.id, HOOK, "lead")).rejects.toMatchObject({ code: "bitrix_bad_url" });
    setBitrixFetch(async () => { throw new Error("getaddrinfo ENOTFOUND"); });
    await expect(connectBitrix(project.id, HOOK, "lead")).rejects.toMatchObject({ status: 502, code: "bitrix_unreachable" });
    expect((await bitrixInfo(project.id)).enabled).toBe(false);
  });
});

describe("leads follow into Bitrix24 (classic CRM)", () => {
  it("changes update the same lead; a new phone replaces the old one instead of adding a second", async () => {
    const { project } = await makeProject();
    const g = fakeBitrix();
    await connectBitrix(project.id, HOOK, "lead");
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    await drain();
    const bxId = [...g.leads.keys()][0];

    await sql`UPDATE leads SET status = 'in_progress' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    expect(g.leads.get(bxId)).toMatchObject({ STATUS_ID: "IN_PROCESS" });
    expect(g.calls.filter((c) => c.method === "crm.lead.get")).toHaveLength(0); // nothing about the person changed

    await sql`UPDATE leads SET status = 'won', name = 'Арман Иванов', phone = '+77010000000' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    const lead = g.leads.get(bxId);
    expect(lead).toMatchObject({ STATUS_ID: "CONVERTED", NAME: "Арман Иванов" });
    expect(lead.PHONE).toHaveLength(1);
    expect(lead.PHONE[0].VALUE).toBe("+77010000000");
    await sql`UPDATE leads SET status = 'lost' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    expect(g.leads.get(bxId)).toMatchObject({ STATUS_ID: "JUNK" });
    expect(g.leads.size).toBe(1);
    expect(await bitrixInfo(project.id)).toMatchObject({ enabled: true, last_error: null });
  });

  it("escapes customer text in the comment so it cannot inject HTML into the CRM", async () => {
    const { project } = await makeProject();
    const g = fakeBitrix();
    await connectBitrix(project.id, HOOK, "lead");
    const id = await addLead(project.id, { request: '<img src=x onerror=alert(1)> & "more"' });
    await leadChanged(project.id, id);
    await drain();
    const lead = [...g.leads.values()][0];
    expect(lead.COMMENTS).not.toContain("<img");
    expect(lead.COMMENTS).toContain("&lt;img src=x onerror=alert(1)&gt; &amp;");
  });

  it("creates the record again when it was deleted in Bitrix24, and keeps the error visible and retries when Bitrix24 is down", async () => {
    const { project } = await makeProject();
    const g = fakeBitrix();
    await connectBitrix(project.id, HOOK, "lead");
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    await drain();
    g.leads.clear();
    await syncLeadToBitrix({ projectId: project.id, leadId: id });
    expect(g.leads.size).toBe(1);

    fakeBitrix({ error: { status: 500, body: { error: "INTERNAL_SERVER_ERROR", error_description: "boom" } } });
    await expect(syncLeadToBitrix({ projectId: project.id, leadId: id })).rejects.toThrow(/bitrix_error: INTERNAL_SERVER_ERROR/);
    expect(((await bitrixInfo(project.id)) as any).last_error).toMatch(/INTERNAL_SERVER_ERROR/);
    fakeBitrix({ error: { body: { error: "QUERY_LIMIT_EXCEEDED", error_description: "x" } } });
    await expect(syncLeadToBitrix({ projectId: project.id, leadId: id })).rejects.toThrow("bitrix_rate_limited");
    fakeBitrix();
    await syncLeadToBitrix({ projectId: project.id, leadId: id }); // old ids unknown to the fresh fake -> created again
    expect(((await bitrixInfo(project.id)) as any).last_error).toBeNull();
  });

  it("does nothing when not connected and stops after disconnect", async () => {
    const { project } = await makeProject();
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'bitrix.sync'`).toHaveLength(0);
    fakeBitrix();
    await connectBitrix(project.id, HOOK, "lead");
    await drain();
    await disconnectBitrix(project.id);
    expect(await bitrixInfo(project.id)).toEqual({ enabled: false });
    await leadChanged(project.id, id);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'bitrix.sync' AND status = 'pending'`).toHaveLength(0);
  });
});

describe("Bitrix24 simple CRM (deals) and settings", () => {
  it("creates one contact per customer and a deal in the chosen pipeline, and moves the deal with the status", async () => {
    const { project } = await makeProject();
    const g = fakeBitrix();
    await connectBitrix(project.id, HOOK, "deal");
    const first = await addLead(project.id, { customer: "same" });
    await leadChanged(project.id, first);
    await drain();
    expect([...g.deals.values()][0]).toMatchObject({ TITLE: "Арман Муратов — Стрижка бороды", STAGE_ID: "NEW" });
    expect(g.contacts.size).toBe(1);
    const second = await addLead(project.id, { customer: "same", request: "Укладка" });
    await leadChanged(project.id, second);
    await drain();
    expect(g.deals.size).toBe(2);
    expect(g.contacts.size).toBe(1); // the returning customer reuses the contact
    const [d1, d2] = [...g.deals.values()];
    expect(d1.CONTACT_ID).toBe(d2.CONTACT_ID);

    await sql`UPDATE leads SET status = 'won' WHERE id = ${first}`;
    await leadChanged(project.id, first);
    await drain();
    expect([...g.deals.values()][0]).toMatchObject({ STAGE_ID: "WON" });

    // the owner picks another pipeline: records move there when they change
    const saved: any = await saveBitrixSettings(project.id, { entity: "deal", pipeline_id: "2", status_map: { new: "C2:NEW", in_progress: "C2:NEW", won: "C2:WON", lost: "C2:LOSE" } });
    expect(saved.pipelines.map((p: any) => p.name)).toEqual(["General", "Online sales"]);
    await sql`UPDATE leads SET status = 'lost' WHERE id = ${second}`;
    await leadChanged(project.id, second);
    await drain();
    expect([...g.deals.values()][1]).toMatchObject({ STAGE_ID: "C2:LOSE", CATEGORY_ID: 2 });
  });

  it("rejects stages from another pipeline, resend works, check reports problems", async () => {
    const { project } = await makeProject();
    const g = fakeBitrix();
    await connectBitrix(project.id, HOOK, "lead");
    await addLead(project.id);
    await drain();
    await expect(saveBitrixSettings(project.id, { entity: "lead", pipeline_id: "", status_map: { new: "C2:NEW" } })).rejects.toMatchObject({ code: "bitrix_bad_pipeline" });
    await expect(saveBitrixSettings(project.id, { entity: "deal", pipeline_id: "999", status_map: {} })).rejects.toMatchObject({ code: "bitrix_bad_pipeline" });
    // switching to deals with nothing chosen falls back to that pipeline's sensible defaults
    const sw: any = await saveBitrixSettings(project.id, { entity: "deal", pipeline_id: "0", status_map: {} });
    expect(sw).toMatchObject({ entity: "deal", pipeline_id: "0", status_map: { new: "NEW", in_progress: "PREPARATION", won: "WON", lost: "LOSE" } });
    await saveBitrixSettings(project.id, { entity: "lead", pipeline_id: "", status_map: {} });
    expect(await resyncBitrix(project.id)).toEqual({ queued: 1 });
    await drain();
    expect(g.leads.size).toBe(1); // updated, not duplicated
    expect(await checkBitrix(project.id)).toEqual({ ok: true, error: null });
    fakeBitrix({ code: "rotatedCode1234567" });
    expect(await checkBitrix(project.id)).toEqual({ ok: false, error: "bitrix_bad_webhook" });
  });

  it("works through the dashboard API without ever returning the webhook address", async () => {
    const { project } = await makeProject();
    fakeBitrix();
    const p = (await getProject(project.id))!;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = (await dispatchAdmin(new Request(`http://x/api/admin/${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), p, path.split("/"))) as any;
      return res instanceof Response ? res.json() : res;
    };
    expect(await call("GET", "integrations/bitrix24")).toEqual({ enabled: false });
    const connected = await call("POST", "integrations/bitrix24/connect", { webhook: HOOK });
    expect(connected).toMatchObject({ enabled: true, entity: "lead" });
    expect(JSON.stringify(connected)).not.toContain("abcd1234efgh5678");
    expect(JSON.stringify(await call("GET", "integrations/bitrix24"))).not.toContain("abcd1234efgh5678");
    expect((await call("DELETE", "integrations/bitrix24")).enabled).toBe(false);
  });
});
