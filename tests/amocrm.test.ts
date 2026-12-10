/* eslint-disable @typescript-eslint/no-explicit-any -- the fake amoCRM handles arbitrary JSON */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { dispatchAdmin } from "@/server/admin-api";
import { closeSql, sql } from "@/server/db";
import { checkAmo, connectAmo, disconnectAmo, normalizeAmoUrl, resyncAmo, saveAmoSettings, setAmoFetch, syncLeadToAmo, amoInfo } from "@/server/integrations/amocrm";
import { leadChanged } from "@/server/integrations";
import { getProject } from "@/server/projects";
import { drain, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setAmoFetch(null));

const TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.fake-long-lived-token-value";
const BASE = "https://mybiz.amocrm.ru";

/** A small pretend amoCRM: knows one pipeline, keeps deals and contacts, records every call. */
function fakeAmo(opts: { token?: string; pipelines?: unknown[]; failWith?: number } = {}) {
  const token = opts.token ?? TOKEN;
  const calls: { method: string; path: string; body: any; auth: string | null }[] = [];
  const deals = new Map<number, any>();
  const contacts = new Map<number, any>();
  const notes: any[] = [];
  let id = 1000;
  const pipelines = opts.pipelines ?? [
    { id: 77, name: "Sales", is_main: true, _embedded: { statuses: [{ id: 5001, name: "Incoming", sort: 10, type: 1 }, { id: 5002, name: "Talking", sort: 20 }, { id: 5003, name: "Offer sent", sort: 30 }, { id: 142, name: "Won", sort: 10000 }, { id: 143, name: "Lost", sort: 11000 }] } },
    { id: 88, name: "Other", _embedded: { statuses: [{ id: 6001, name: "Start", sort: 10 }, { id: 142, name: "Won", sort: 10000 }, { id: 143, name: "Lost", sort: 11000 }] } },
  ];
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  setAmoFetch(async (url, init) => {
    const u = new URL(url);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const auth = (init?.headers as Record<string, string>)?.authorization ?? null;
    calls.push({ method, path: u.pathname + u.search, body, auth });
    if (u.hostname !== "mybiz.amocrm.ru") throw new Error(`getaddrinfo ENOTFOUND ${u.hostname}`);
    if (opts.failWith) return new Response("boom", { status: opts.failWith });
    if (auth !== `Bearer ${token}`) return new Response("", { status: 401 });
    const p = u.pathname.replace("/api/v4", "");
    if (method === "GET" && p === "/account") return json({ id: 1, name: "My Business" });
    if (method === "GET" && p === "/leads/pipelines") return json({ _embedded: { pipelines } });
    if (method === "POST" && p === "/leads/complex") {
      const out = body.map((d: any) => {
        const lead = { ...d, id: ++id };
        const contact = d._embedded?.contacts?.[0];
        let contact_id: number | null = null;
        if (contact) {
          contact_id = ++id;
          contacts.set(contact_id, contact);
        }
        deals.set(lead.id, lead);
        return { id: lead.id, contact_id, company_id: null, request_id: "0" };
      });
      return json(out, 202);
    }
    if (method === "POST" && p === "/leads") {
      const created = body.map((d: any) => {
        const lead = { ...d, id: ++id };
        deals.set(lead.id, lead);
        return { id: lead.id };
      });
      return json({ _embedded: { leads: created } }, 200);
    }
    let m = p.match(/^\/leads\/(\d+)$/);
    if (method === "PATCH" && m) {
      if (!deals.has(Number(m[1]))) return new Response("", { status: 404 });
      deals.set(Number(m[1]), { ...deals.get(Number(m[1])), ...body });
      return json({ id: Number(m[1]) });
    }
    m = p.match(/^\/contacts\/(\d+)$/);
    if (method === "PATCH" && m) {
      contacts.set(Number(m[1]), { ...contacts.get(Number(m[1])), ...body });
      return json({ id: Number(m[1]) });
    }
    m = p.match(/^\/leads\/(\d+)\/notes$/);
    if (method === "POST" && m) {
      notes.push({ lead: Number(m[1]), ...body[0] });
      return json({ _embedded: { notes: [{ id: 1 }] } }, 200);
    }
    return new Response("", { status: 404 });
  });
  return { calls, deals, contacts, notes };
}

async function addLead(projectId: string, v: { name?: string; phone?: string; request?: string; test?: boolean; customer?: string } = {}) {
  const customer = v.customer ?? `ext${Math.random()}`;
  const [cu] = (await sql`SELECT id FROM customers WHERE project_id = ${projectId} AND external_id = ${customer}`).length
    ? await sql`SELECT id FROM customers WHERE project_id = ${projectId} AND external_id = ${customer}`
    : await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${projectId}, 'telegram', ${customer}) RETURNING id`;
  const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel, is_test) VALUES (${projectId}, ${cu.id}, 'telegram', ${!!v.test}) ON CONFLICT (project_id, customer_id) DO UPDATE SET channel = 'telegram' RETURNING id`;
  const [l] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, fields)
    VALUES (${projectId}, ${cv.id}, ${cu.id}, ${v.name ?? "Арман Муратов"}, ${v.phone ?? "+77023367482"}, ${v.request ?? "Стрижка бороды"}, '{"service":"Борода"}'::jsonb) RETURNING id`;
  return l.id as string;
}

describe("amoCRM address check", () => {
  it("accepts only real amoCRM account addresses", () => {
    expect(normalizeAmoUrl("mybiz.amocrm.ru")).toBe(BASE);
    expect(normalizeAmoUrl("https://MyBiz.amocrm.ru/leads/pipeline/77/?x=1")).toBe(BASE);
    expect(normalizeAmoUrl("https://mybiz.amocrm.com")).toBe("https://mybiz.amocrm.com");
    expect(normalizeAmoUrl("https://mybiz.kommo.com/")).toBe("https://mybiz.kommo.com");
    for (const bad of ["", "https://evil.example.com", "https://amocrm.ru", "https://mybiz.amocrm.ru.evil.com", "https://evil.com/mybiz.amocrm.ru", "https://user:pw@mybiz.amocrm.ru", "https://mybiz.amocrm.ru:8443", "ftp://mybiz.amocrm.ru", "http://169.254.169.254"]) expect(normalizeAmoUrl(bad), bad).toBeNull();
  });
});

describe("connecting amoCRM", () => {
  it("proves the token works, picks sensible stages, stores the token encrypted, and sends existing leads", async () => {
    const { project } = await makeProject();
    const first = await addLead(project.id);
    await addLead(project.id, { name: "Test", test: true });
    const g = fakeAmo();
    const info = await connectAmo(project.id, "mybiz.amocrm.ru", ` ${TOKEN} `);
    expect(info).toMatchObject({ enabled: true, base_url: BASE, account_name: "My Business", pipeline_id: 77 });
    // new -> first usable stage (not the "incoming" one), in progress -> second, closed stages are the fixed ones
    expect((info as any).status_map).toEqual({ new: 5002, in_progress: 5003, won: 142, lost: 143 });
    expect((info as any).pipelines.map((p: any) => p.name)).toEqual(["Sales", "Other"]);
    const [row] = await sql`SELECT token_enc FROM amocrm WHERE project_id = ${project.id}`;
    expect(row.token_enc).not.toContain(TOKEN);
    expect(JSON.stringify(info)).not.toContain(TOKEN);
    await drain();
    expect(g.deals.size).toBe(1); // the test-chat lead is skipped
    const deal = [...g.deals.values()][0];
    expect(deal).toMatchObject({ name: "Арман Муратов — Стрижка бороды", pipeline_id: 77, status_id: 5002 });
    expect(deal._embedded.contacts[0]).toMatchObject({ name: "Арман Муратов", custom_fields_values: [{ field_code: "PHONE", values: [{ value: "+77023367482", enum_code: "WORK" }] }] });
    expect(g.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
    expect(g.notes[0].params.text).toContain("Стрижка бороды");
    expect(g.notes[0].params.text).toContain("Telegram");
    const [link] = await sql`SELECT amo_lead_id FROM amocrm_links WHERE lead_id = ${first}`;
    expect(Number(link.amo_lead_id)).toBe(deal.id);
  });

  it("explains a wrong token, a wrong address and an unreachable account", async () => {
    const { project } = await makeProject();
    fakeAmo({ token: "another-token-of-sufficient-length" });
    await expect(connectAmo(project.id, "mybiz.amocrm.ru", TOKEN)).rejects.toMatchObject({ status: 400, code: "amo_bad_token" });
    await expect(connectAmo(project.id, "https://evil.example.com", TOKEN)).rejects.toMatchObject({ code: "amo_bad_url" });
    await expect(connectAmo(project.id, "mybiz.amocrm.ru", "short")).rejects.toMatchObject({ code: "amo_bad_token" });
    await expect(connectAmo(project.id, "other.amocrm.ru", TOKEN)).rejects.toMatchObject({ status: 502, code: "amo_unreachable" });
    expect((await amoInfo(project.id)).enabled).toBe(false);
  });
});

describe("leads follow into amoCRM", () => {
  it("changes update the same deal (name, stage), the contact is rewritten only when name or phone changed", async () => {
    const { project } = await makeProject();
    const g = fakeAmo();
    await connectAmo(project.id, BASE, TOKEN);
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    await drain();
    const dealId = [...g.deals.keys()][0];
    const writes = () => g.calls.filter((c) => c.method !== "GET").length;

    await sql`UPDATE leads SET status = 'in_progress' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    expect(g.deals.size).toBe(1);
    expect(g.deals.get(dealId)).toMatchObject({ status_id: 5003 });
    expect(g.calls.some((c) => c.method === "PATCH" && c.path.includes("/contacts/"))).toBe(false); // owner edits in amoCRM are not overwritten

    await sql`UPDATE leads SET status = 'won', name = 'Арман Муратов-Иванов' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    expect(g.deals.get(dealId)).toMatchObject({ status_id: 142 });
    expect([...g.contacts.values()][0].name).toBe("Арман Муратов-Иванов");
    await sql`UPDATE leads SET status = 'lost' WHERE id = ${id}`;
    await leadChanged(project.id, id);
    await drain();
    expect(g.deals.get(dealId)).toMatchObject({ status_id: 143 });
    expect(g.deals.size).toBe(1);
    expect(writes()).toBeGreaterThan(3);
    const info = await amoInfo(project.id);
    expect(info).toMatchObject({ enabled: true, last_error: null });
    expect((info as any).synced_count).toBeGreaterThanOrEqual(4);
  });

  it("a returning customer's new lead reuses the contact", async () => {
    const { project } = await makeProject();
    const g = fakeAmo();
    await connectAmo(project.id, BASE, TOKEN);
    const a = await addLead(project.id, { customer: "same" });
    await leadChanged(project.id, a);
    await drain();
    const [contactId] = [...g.contacts.keys()];
    await sql`DELETE FROM leads WHERE id = ${a}`; // keep the link of a different lead below
    const b = await addLead(project.id, { customer: "other-cust" });
    await leadChanged(project.id, b);
    await drain();
    expect(g.contacts.size).toBe(2); // different customers have different contacts
    const c = await addLead(project.id, { customer: "other-cust", request: "Укладка" });
    await leadChanged(project.id, c);
    await drain();
    expect(g.contacts.size).toBe(2); // same customer: no third contact
    expect(g.deals.size).toBe(3);
    const second = [...g.deals.values()].at(-1);
    expect(second._embedded.contacts).toEqual([{ id: expect.any(Number) }]);
    void contactId;
  });

  it("creates the deal again when it was deleted in amoCRM, and keeps retrying with the error visible when amoCRM is down", async () => {
    const { project } = await makeProject();
    const g = fakeAmo();
    await connectAmo(project.id, BASE, TOKEN);
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    await drain();
    g.deals.clear(); // the manager deleted the deal
    await syncLeadToAmo({ projectId: project.id, leadId: id });
    expect(g.deals.size).toBe(1);

    fakeAmo({ failWith: 500 });
    await expect(syncLeadToAmo({ projectId: project.id, leadId: id })).rejects.toThrow(/amo_http_500/);
    expect(((await amoInfo(project.id)) as any).last_error).toMatch(/amo_http_500/);
    fakeAmo({ failWith: 429 });
    await expect(syncLeadToAmo({ projectId: project.id, leadId: id })).rejects.toThrow("amo_rate_limited");
    fakeAmo();
    // the old deal ids are unknown to this fresh fake -> 404 -> created again, error cleared
    await syncLeadToAmo({ projectId: project.id, leadId: id });
    expect(((await amoInfo(project.id)) as any).last_error).toBeNull();
  });

  it("does nothing when amoCRM is not connected, and stops after disconnect", async () => {
    const { project } = await makeProject();
    const id = await addLead(project.id);
    await leadChanged(project.id, id);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'amo.sync'`).toHaveLength(0);
    fakeAmo();
    await connectAmo(project.id, BASE, TOKEN);
    await drain();
    await disconnectAmo(project.id);
    expect(await amoInfo(project.id)).toEqual({ enabled: false });
    await leadChanged(project.id, id);
    expect(await sql`SELECT 1 FROM jobs WHERE type = 'amo.sync' AND status = 'pending'`).toHaveLength(0);
  });
});

describe("amoCRM settings", () => {
  it("lets the owner choose the pipeline and stages, rejects stages from another pipeline, resend works, check reports problems", async () => {
    const { project } = await makeProject();
    const g = fakeAmo();
    await connectAmo(project.id, BASE, TOKEN);
    const id = await addLead(project.id);
    await drain();
    await sql`UPDATE leads SET status = 'in_progress' WHERE id = ${id}`;
    await expect(saveAmoSettings(project.id, { pipeline_id: 88, status_map: { new: 5002 } })).rejects.toMatchObject({ code: "amo_bad_pipeline" });
    await expect(saveAmoSettings(project.id, { pipeline_id: 999, status_map: {} })).rejects.toMatchObject({ code: "amo_bad_pipeline" });
    const saved = await saveAmoSettings(project.id, { pipeline_id: 88, status_map: { new: 6001, in_progress: 6001, won: 142, lost: 143 } });
    expect(saved).toMatchObject({ pipeline_id: 88 });
    expect(await resyncAmo(project.id)).toEqual({ queued: 1 });
    await drain();
    expect([...g.deals.values()][0]).toMatchObject({ pipeline_id: 88, status_id: 6001 });
    expect(await checkAmo(project.id)).toEqual({ ok: true, error: null });
    fakeAmo({ token: "rotated-token-of-sufficient-length" });
    expect(await checkAmo(project.id)).toEqual({ ok: false, error: "amo_bad_token" });
  });

  it("works through the dashboard API without ever returning the token", async () => {
    const { project } = await makeProject();
    fakeAmo();
    const p = (await getProject(project.id))!;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = (await dispatchAdmin(new Request(`http://x/api/admin/${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), p, path.split("/"))) as any;
      return res instanceof Response ? res.json() : res;
    };
    expect(await call("GET", "integrations/amocrm")).toEqual({ enabled: false });
    const connected = await call("POST", "integrations/amocrm/connect", { url: BASE, token: TOKEN });
    expect(connected.enabled).toBe(true);
    expect(JSON.stringify(connected)).not.toContain(TOKEN);
    expect(JSON.stringify(await call("GET", "integrations/amocrm"))).not.toContain(TOKEN);
    expect((await call("DELETE", "integrations/amocrm")).enabled).toBe(false);
  });
});
