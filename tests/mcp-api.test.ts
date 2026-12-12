import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql, closeSql } from "@/server/db";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { dispatchAdmin } from "@/server/admin-api";
import { handleRpc } from "@/server/mcp";
import { getProject, requireProject } from "@/server/projects";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);

async function call(p: NonNullable<Awaited<ReturnType<typeof getProject>>>, name: string, args: Record<string, unknown> = {}) {
  const r = (await handleRpc(p, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as { result: { content: { text: string }[]; isError?: boolean } };
  return { error: !!r.result.isError, text: r.result.content[0].text, data: r.result.isError ? null : JSON.parse(r.result.content[0].text) };
}

describe("MCP connector and admin API", () => {
  beforeEach(resetDb);

  it("lists tools, never exposes deletion, and upserts prices without removing items", async () => {
    const { project } = await makeProject({ prices: [["Cleaning", "25 000 ₸"], ["Whitening", "60 000 ₸"]] });
    const p = (await getProject(project.id))!;
    const init = (await handleRpc(p, { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } })) as { result: { serverInfo: { name: string } } };
    expect(init.result.serverInfo.name).toBe("slotflow");
    expect(await handleRpc(p, { jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const list = (await handleRpc(p, { jsonrpc: "2.0", id: 1, method: "tools/list" })) as { result: { tools: { name: string }[] } };
    const names = list.result.tools.map((t) => t.name);
    expect(names).toContain("send_message");
    expect(names.some((n) => /delete|remove/.test(n))).toBe(false);

    const r = await call(p, "upsert_prices", { items: [{ name: "cleaning", price: "27 000 ₸" }, { name: "Implant", price: "250 000 ₸" }] });
    expect(r.data).toMatchObject({ ok: true, added: 1, updated: 1 });
    const prices = await sql`SELECT name, price FROM price_items WHERE project_id = ${p.id} ORDER BY sort`;
    expect(prices.map((x) => `${x.name}=${x.price}`)).toEqual(["Cleaning=27 000 ₸", "Whitening=60 000 ₸", "Implant=250 000 ₸"]);
  });

  it("requires an owner confirmation code before messaging a customer", async () => {
    const sent = captureTelegram();
    const { project, channel } = await makeProject({ prices: [["Cleaning", "25 000 ₸"]] });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555001, "How much is cleaning?"));
    await drain();
    const before = sent.length;
    const p = (await getProject(project.id))!;
    const [conv] = await sql`SELECT id FROM conversations WHERE project_id = ${p.id}`;

    const first = await call(p, "send_message", { conversation_id: conv.id, text: "We have a free slot at 15:00" });
    expect(first.data.status).toBe("confirmation_required");
    expect(sent.length).toBe(before);
    const [note] = await sql`SELECT text FROM notifications WHERE project_id = ${p.id} AND kind = 'confirm'`;
    const code = /: ([A-Z0-9]{6})/.exec(note.text)![1];

    const wrong = await call(p, "send_message", { conversation_id: conv.id, text: "We have a free slot at 15:00", confirmation_code: "AAAAAA" });
    expect(wrong.error).toBe(true);
    const changed = await call(p, "send_message", { conversation_id: conv.id, text: "Different text", confirmation_code: code });
    expect(changed.error).toBe(true);
    expect(sent.length).toBe(before);

    const ok = await call(p, "send_message", { conversation_id: conv.id, text: "We have a free slot at 15:00", confirmation_code: code.toLowerCase() });
    expect(ok.data.status).toBe("sent");
    expect(sent.at(-1)!.text).toBe("We have a free slot at 15:00");
    const again = await call(p, "send_message", { conversation_id: conv.id, text: "We have a free slot at 15:00", confirmation_code: code });
    expect(again.error).toBe(true);
    const [c] = await sql`SELECT mode FROM conversations WHERE id = ${conv.id}`;
    expect(c.mode).toBe("human");
  });

  it("authenticates admin requests by token and isolates projects", async () => {
    const a = await makeProject();
    const b = await makeProject();
    const req = (token: string) => new Request("http://x/api/admin/project", { headers: { Authorization: `Bearer ${token}` } });
    await expect(requireProject(req("x".repeat(43)))).rejects.toMatchObject({ status: 401 });
    const pa = await requireProject(req(a.token));
    expect(pa.id).toBe(a.project.id);
    const [convB] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${b.project.id}, 'telegram', '1') RETURNING id`;
    const [cb] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${b.project.id}, ${convB.id}, 'telegram') RETURNING id`;
    await expect(dispatchAdmin(new Request(`http://x/api/admin/conversations/${cb.id}`), pa, ["conversations", cb.id])).rejects.toMatchObject({ status: 404 });
    const info = await (await dispatchAdmin(new Request("http://x/api/admin/project"), pa, ["project"])).json();
    expect(info.project.name).toBe("Smile Dental");
    expect(JSON.stringify(info)).not.toContain("admin_token_hash");
  });
});

describe("MCP tool metadata and paging (mcp-builder best practices, #59)", () => {
  beforeEach(resetDb);

  it("gives every tool a title and all four behaviour hints, so a client can decide what needs confirmation", async () => {
    const { project } = await makeProject();
    const p = (await getProject(project.id))!;
    const list = (await handleRpc(p, { jsonrpc: "2.0", id: 1, method: "tools/list" })) as { result: { tools: { name: string; title?: string; annotations?: Record<string, unknown> }[] } };
    for (const t of list.result.tools) {
      expect(typeof t.title, `${t.name} title`).toBe("string");
      for (const hint of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"]) expect(typeof t.annotations?.[hint], `${t.name} ${hint}`).toBe("boolean");
    }
    const byName = Object.fromEntries(list.result.tools.map((t) => [t.name, t.annotations]));
    expect(byName.get_stats).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(byName.send_message).toMatchObject({ readOnlyHint: false, openWorldHint: true });
  });

  it("pages the list tools and says when there is more, instead of cutting the list silently", async () => {
    const { project } = await makeProject();
    const p = (await getProject(project.id))!;
    for (let i = 0; i < 3; i++) {
      const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${p.id}, 'telegram', ${`page${i}`}) RETURNING id`;
      const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${p.id}, ${cu.id}, 'telegram') RETURNING id`;
      await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request) VALUES (${p.id}, ${cv.id}, ${cu.id}, ${`Lead ${i}`}, '+77000000000', 'x')`;
    }
    const first = await call(p, "list_leads", { limit: 2 });
    expect(first.data).toMatchObject({ total: 3, count: 2, offset: 0, has_more: true, next_offset: 2 });
    expect(first.data.items).toHaveLength(2);
    const second = await call(p, "list_leads", { limit: 2, offset: 2 });
    expect(second.data).toMatchObject({ total: 3, count: 1, offset: 2, has_more: false, next_offset: null });
    const all = await call(p, "list_leads", {});
    expect(all.data).toMatchObject({ total: 3, count: 3, has_more: false });
    const conv = await call(p, "list_conversations", { limit: 1 });
    expect(conv.data).toMatchObject({ total: 3, count: 1, has_more: true });
    expect((await call(p, "list_unanswered", {})).data).toMatchObject({ total: 0, count: 0, has_more: false, items: [] });
  });
});
