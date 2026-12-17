import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { validate as validateOpenApi } from "@readme/openapi-parser";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as liveGet } from "@/app/api/live/route";
import { GET as readyGet } from "@/app/api/ready/route";
import { GET as servingGet } from "@/app/api/serving/route";
import { GET as statsGet } from "@/app/api/stats/route";
import { GET as captchaGet } from "@/app/api/captcha/route";
import { GET as v1Get, PATCH as v1Patch } from "@/app/api/v1/[...path]/route";
import { GET as widgetGet } from "@/app/api/widget/[key]/route";
import { ADMIN_ROUTE_KEYS, dispatchAdmin } from "@/server/admin-api";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { closeSql, sql } from "@/server/db";
import { freeSlots } from "@/server/engine/booking";
import { getProject } from "@/server/projects";
import { handle } from "@/server/http";
import { V1_ROUTES } from "@/server/v1-routes";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

type TestProject = NonNullable<Awaited<ReturnType<typeof getProject>>>;

async function adminResponse(req: Request, p: TestProject, path: string[]) {
  return handle(async () => await dispatchAdmin(req, p, path) as Response)();
}

const SPEC_PATH = join(process.cwd(), "docs/specs/openapi.yaml");
const spec = parse(readFileSync(SPEC_PATH, "utf8")) as { paths: Record<string, Record<string, unknown>>; components: { schemas: Record<string, unknown> } };
const METHODS = ["get", "post", "put", "patch", "delete"];

/** "METHOD /path" for every operation in the spec, optionally limited to a path prefix. */
function specOps(filter: (path: string) => boolean): string[] {
  return Object.entries(spec.paths)
    .filter(([path]) => filter(path))
    .flatMap(([path, item]) => METHODS.filter((m) => m in item).map((m) => `${m.toUpperCase()} ${path}`))
    .sort();
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("OpenAPI contract: the document itself", () => {
  it("is a valid OpenAPI 3.1 document", async () => {
    const result = await validateOpenApi(SPEC_PATH);
    expect(result.valid, JSON.stringify((result as { errors?: unknown }).errors ?? [])).toBe(true);
    expect((spec as unknown as { openapi: string }).openapi).toBe("3.1.0");
  });

  it("gives every operation a unique operationId", () => {
    const ids: string[] = [];
    for (const item of Object.values(spec.paths)) for (const m of METHODS) if (m in item) ids.push((item[m] as { operationId?: string }).operationId ?? "");
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("documents the owner-send idempotency contract (#292)", () => {
    const operation = spec.paths["/api/admin/conversations/{id}/send"]?.post as {
      parameters?: { name?: string; in?: string; required?: boolean; schema?: { maxLength?: number } }[];
      requestBody?: { required?: boolean; content?: { "application/json"?: { schema?: { $ref?: string } } } };
      responses?: Record<string, unknown>;
    } | undefined;
    expect(operation?.parameters).toContainEqual(expect.objectContaining({
      name: "Idempotency-Key", in: "header", required: false,
    }));
    expect(operation?.requestBody?.required).toBe(true);
    expect(operation?.requestBody?.content?.["application/json"]?.schema?.$ref).toBe("#/components/schemas/OwnerMessageSendRequest");
    expect(operation?.responses?.["409"]).toBeTruthy();
    expect(operation?.responses?.["502"]).toBeTruthy();
  });

  it("documents dashboard validation failures with reusable 400 error responses", () => {
    const responses = (spec as unknown as { components: { responses: Record<string, unknown> } }).components.responses;
    expect(responses.InvalidInput).toBeTruthy();
    expect(responses.InvalidJson).toBeTruthy();
    for (const [path, method] of [
      ["/api/admin/analytics", "get"],
      ["/api/admin/conversations", "get"],
      ["/api/admin/bookings/log", "get"],
      ["/api/admin/leads/{id}", "patch"],
    ] as const) {
      const operation = spec.paths[path]?.[method] as { responses?: Record<string, { $ref?: string }> } | undefined;
      expect(operation?.responses?.["400"]?.$ref).toBe("#/components/responses/InvalidInput");
    }
  });
});

describe("OpenAPI contract: routes in code == routes in the spec (no drift)", () => {
  it("every Next.js route handler is documented, and nothing documented is missing in code", () => {
    const root = join(process.cwd(), "src/app/api");
    const inCode: string[] = [];
    for (const file of walk(root).filter((f) => f.endsWith(`${sep}route.ts`))) {
      const urlPath = "/api/" + relative(root, file).split(sep).slice(0, -1).join("/").replace(/\[([^\].]+)\]/g, "{$1}");
      if (urlPath.includes("[...")) continue; // catch-all routes (v1, admin) are checked against their route tables below
      const source = readFileSync(file, "utf8");
      for (const m of source.matchAll(/export\s+(?:async\s+function|function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) inCode.push(`${m[1]} ${urlPath}`);
    }
    const documented = specOps((p) => !p.startsWith("/api/v1/") && !p.startsWith("/api/admin/"));
    expect(inCode.sort()).toEqual(documented);
  });

  it("the owner REST API (/api/v1) lists exactly the routes the code allows", () => {
    const inCode = V1_ROUTES.map(([m, pattern]) => `${m} /api/v1/${pattern.replace(/:id/g, "{id}")}`).sort();
    expect(specOps((p) => p.startsWith("/api/v1/"))).toEqual(inCode);
  });

  it("the dashboard API (/api/admin) lists exactly the routes of the admin route table", () => {
    const inCode = ADMIN_ROUTE_KEYS.map((key) => {
      const [m, pattern] = key.split(" ");
      return `${m} /api/admin/${pattern.replace(/:id/g, "{id}")}`;
    }).sort();
    expect(specOps((p) => p.startsWith("/api/admin/"))).toEqual(inCode);
  });
});

describe("OpenAPI contract: real responses match the documented schemas", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: "spec", ...(spec as object) });
  const schema = (name: string) => {
    const v = ajv.getSchema(`spec#/components/schemas/${name}`);
    if (!v) throw new Error(`schema ${name} not found in the spec`);
    return v;
  };
  const conforms = (name: string, data: unknown) => {
    const v = schema(name);
    expect(v(data), `${name}: ${JSON.stringify(v.errors)}`).toBe(true);
  };

  type P = NonNullable<Awaited<ReturnType<typeof getProject>>>;
  async function owner() {
    captureTelegram();
    const { project, channel, token } = await makeProject({ booking: true, prices: [["Haircut", "5000"]] });
    const p = (await getProject(project.id)) as P;
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555001, "I want to book an appointment"));
    await drain();
    const slots = await freeSlots(p, { days: 3, limit: 1 });
    await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(555001, `${slots[0].local} please, my name is Dana, phone +7 701 000 00 00`));
    await drain();
    const [conv] = await sql`SELECT id, customer_id FROM conversations WHERE project_id = ${p.id}`;
    const [hasLead] = await sql`SELECT id FROM leads WHERE project_id = ${p.id} LIMIT 1`;
    if (!hasLead) await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request) VALUES (${p.id}, ${conv.id}, ${conv.customer_id}, 'Dana', '+77010000000', 'haircut')`;
    return { p, token, conversationId: conv.id as string, channelId: channel.id as string };
  }

  const v1 = (token: string, method: "GET" | "PATCH", path: string, body?: unknown) => {
    const req = new Request(`http://x/api/v1/${path}`, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const ctx = { params: Promise.resolve({ path: path.split("?")[0].split("/") }) } as never;
    return (method === "GET" ? v1Get : v1Patch)(req, ctx);
  };

  it("GET /api/v1/* returns what the spec says", async () => {
    const { token, conversationId } = await owner();
    const cases: [string, string][] = [
      ["project", "ProjectResponse"],
      ["bookings", "BookingsResponse"],
      ["analytics", "Analytics"],
      ["usage", "UsageResponse"],
    ];
    for (const [path, name] of cases) {
      const res = await v1(token, "GET", path);
      expect(res.status, path).toBe(200);
      conforms(name, await res.json());
    }
    const list = await (await v1(token, "GET", "conversations")).json();
    expect(list.length).toBeGreaterThan(0);
    list.forEach((c: unknown) => conforms("ConversationSummary", c));
    const detail = await (await v1(token, "GET", `conversations/${conversationId}`)).json();
    conforms("ConversationDetail", detail);
    expect(detail.messages.length).toBeGreaterThan(0);
    const leads = await (await v1(token, "GET", "leads")).json();
    expect(leads.length).toBeGreaterThan(0);
    leads.forEach((l: unknown) => conforms("Lead", l));
    const bookings = await (await v1(token, "GET", "bookings")).json();
    expect(bookings.bookings.length).toBeGreaterThan(0);
  });

  it("supports opt-in cursor pagination for owner conversation and lead lists (#289)", async () => {
    const { token, p, conversationId } = await owner();
    const legacyConversations = await (await v1(token, "GET", "conversations")).json();
    expect(Array.isArray(legacyConversations)).toBe(true);
    const conversationPage = await (await v1(token, "GET", "conversations?limit=1")).json();
    expect(conversationPage.items).toHaveLength(1);
    expect(conversationPage).toHaveProperty("next_cursor", null);
    const legacyLeads = await (await v1(token, "GET", "leads")).json();
    expect(Array.isArray(legacyLeads)).toBe(true);
    const [lead] = legacyLeads;
    await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request)
      VALUES (${p.id}, ${conversationId}, ${lead.customer_id}, 'Dana 2', '+77010000002', 'second'),
             (${p.id}, ${conversationId}, ${lead.customer_id}, 'Dana 3', '+77010000003', 'third')`;
    const first = await (await v1(token, "GET", "leads?limit=1")).json();
    expect(first.items).toHaveLength(1);
    expect(first.next_cursor).toEqual(expect.any(String));
    const second = await (await v1(token, "GET", `leads?limit=1&cursor=${encodeURIComponent(first.next_cursor)}`)).json();
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).not.toBe(first.items[0].id);
    expect(second.next_cursor).toEqual(expect.any(String));
    const third = await (await v1(token, "GET", `leads?limit=1&cursor=${encodeURIComponent(second.next_cursor)}`)).json();
    expect(third.items).toHaveLength(1);
    expect(third.next_cursor).toBeNull();
    const invalid = await v1(token, "GET", "leads?limit=1&cursor=invalid");
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: "invalid_cursor" });
    const foreignProjectCursor = Buffer.from(JSON.stringify({
      projectId: "00000000-0000-4000-8000-000000000000",
      resource: "leads",
      createdAt: first.items[0].created_at,
      id: first.items[0].id,
    })).toString("base64url");
    const crossProject = await v1(token, "GET", `leads?limit=1&cursor=${encodeURIComponent(foreignProjectCursor)}`);
    expect(crossProject.status).toBe(400);
    expect(await crossProject.json()).toMatchObject({ error: "invalid_cursor" });
    const invalidLimit = await v1(token, "GET", "conversations?limit=201");
    expect(invalidLimit.status).toBe(400);
    for (const path of ["conversations?limit=0", "conversations?limit=201", "leads?limit=0", "leads?limit=501"]) {
      const boundary = await v1(token, "GET", path);
      expect(boundary.status, path).toBe(400);
    }

    const boundCursor = Buffer.from(JSON.stringify({
      projectId: p.id,
      resource: "conversations",
      filter: "all",
      q: "",
      lastMessageAt: null,
      id: conversationId,
    })).toString("base64url");
    const changedFilter = await v1(token, "GET", `conversations?limit=1&filter=human&cursor=${encodeURIComponent(boundCursor)}`);
    expect(changedFilter.status).toBe(400);
    expect(await changedFilter.json()).toMatchObject({ error: "invalid_cursor" });
    const changedSearch = await v1(token, "GET", `conversations?limit=1&q=Dana&cursor=${encodeURIComponent(boundCursor)}`);
    expect(changedSearch.status).toBe(400);
    expect(await changedSearch.json()).toMatchObject({ error: "invalid_cursor" });
  });

  it("PATCH /api/v1/leads/{id} accepts the documented body and rejects an undocumented status", async () => {
    const { token } = await owner();
    const [lead] = await (await v1(token, "GET", "leads")).json();
    const ok = await v1(token, "PATCH", `leads/${lead.id}`, { status: "won", name: "Dana K." });
    expect(ok.status).toBe(200);
    conforms("Ok", await ok.json());
    const bad = await v1(token, "PATCH", `leads/${lead.id}`, { status: "maybe" });
    expect(bad.status).toBe(400);
    conforms("Error", await bad.json());
  });

  it("errors use the documented shape (missing token, unknown route)", async () => {
    const noToken = await v1Get(new Request("http://x/api/v1/project"), { params: Promise.resolve({ path: ["project"] }) } as never);
    expect(noToken.status).toBe(401);
    conforms("Error", await noToken.json());
    const unknown = await v1Get(new Request("http://x/api/v1/secrets"), { params: Promise.resolve({ path: ["secrets"] }) } as never);
    expect(unknown.status).toBe(404);
    conforms("Error", await unknown.json());
  });

  it("paginates dashboard conversation messages and rejects invalid cursors (#290, #310)", async () => {
    const { p, conversationId } = await owner();
    const legacy = await adminResponse(new Request(`http://x/api/admin/conversations/${conversationId}`), p, ["conversations", conversationId]);
    expect(legacy.status).toBe(200);
    const legacyBody = await legacy.json();
    expect(legacyBody.messages).toEqual(expect.any(Array));
    expect(legacyBody).not.toHaveProperty("messages_next_cursor");
    const first = await adminResponse(
      new Request(`http://x/api/admin/conversations/${conversationId}?message_limit=1`),
      p,
      ["conversations", conversationId],
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.messages.length).toBeLessThanOrEqual(1);
    expect(firstBody).toHaveProperty("messages_next_cursor");
    if (firstBody.messages_next_cursor) {
      const second = await adminResponse(
        new Request(`http://x/api/admin/conversations/${conversationId}?message_limit=1&message_cursor=${encodeURIComponent(firstBody.messages_next_cursor)}`),
        p,
        ["conversations", conversationId],
      );
      expect(second.status).toBe(200);
      const secondBody = await second.json();
      expect(secondBody.messages.length).toBeLessThanOrEqual(1);
      const firstIds = new Set(firstBody.messages.map((m: { id: string }) => m.id));
      expect(secondBody.messages.every((m: { id: string }) => !firstIds.has(m.id))).toBe(true);
    }
    const invalid = await adminResponse(
      new Request(`http://x/api/admin/conversations/${conversationId}?message_cursor=not-a-valid-cursor`),
      p,
      ["conversations", conversationId],
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: "invalid_cursor" });
  });

  it("uses the message ID as a stable tie-breaker across equal-timestamp pages (#308)", async () => {
    const { p, conversationId } = await owner();
    await sql`DELETE FROM messages WHERE conversation_id = ${conversationId}`;
    const timestamp = new Date("2099-01-01T00:00:00.000Z");
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, created_at) VALUES
      (${p.id}, ${conversationId}, 'in', 'customer', 'text', 'tie A', ${timestamp}),
      (${p.id}, ${conversationId}, 'out', 'bot', 'text', 'tie B', ${timestamp}),
      (${p.id}, ${conversationId}, 'in', 'customer', 'text', 'tie C', ${timestamp}),
      (${p.id}, ${conversationId}, 'out', 'bot', 'text', 'tie D', ${timestamp})`;
    const expected = (await sql`SELECT id FROM messages WHERE conversation_id = ${conversationId} ORDER BY created_at, id`).map((m) => m.id);
    const first = await (await adminResponse(new Request(`http://x/api/admin/conversations/${conversationId}?message_limit=2`), p, ["conversations", conversationId])).json();
    expect(first.messages.map((m: { id: string }) => m.id)).toEqual(expected.slice(2));
    expect(first.messages_next_cursor).toEqual(expect.any(String));
    const second = await (await adminResponse(new Request(`http://x/api/admin/conversations/${conversationId}?message_limit=2&message_cursor=${encodeURIComponent(first.messages_next_cursor)}`), p, ["conversations", conversationId])).json();
    expect(second.messages.map((m: { id: string }) => m.id)).toEqual(expected.slice(0, 2));
    expect(second.messages_next_cursor).toBeNull();
    expect([...second.messages, ...first.messages].map((m: { id: string }) => m.id)).toEqual(expected);
  });

  it("retrieves a conversation history containing more than the legacy 500-message cap (#290)", async () => {
    const { p, conversationId } = await owner();
    await sql`DELETE FROM messages WHERE conversation_id = ${conversationId}`;
    const timestamp = new Date("2099-01-01T00:00:00.000Z");
    await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, created_at)
      SELECT ${p.id}, ${conversationId}, 'in', 'customer', 'text', 'page-' || n::text, ${timestamp}
      FROM generate_series(1, 501) AS n`;

    const expected = (await sql`SELECT id FROM messages WHERE conversation_id = ${conversationId} ORDER BY created_at, id`).map((row) => row.id);
    expect(expected).toHaveLength(501);

    let cursor: string | null = null;
    let chronological: { id: string }[] = [];
    let pageCount = 0;
    do {
      const query = cursor
        ? `message_limit=100&message_cursor=${encodeURIComponent(cursor)}`
        : "message_limit=100";
      const response = await adminResponse(
        new Request(`http://x/api/admin/conversations/${conversationId}?${query}`),
        p,
        ["conversations", conversationId],
      );
      expect(response.status).toBe(200);
      const body = await response.json() as { messages: { id: string }[]; messages_next_cursor: string | null };
      expect(body.messages.length).toBeLessThanOrEqual(100);
      if (body.messages_next_cursor) expect(body.messages).toHaveLength(100);
      chronological = [...body.messages, ...chronological];
      cursor = body.messages_next_cursor;
      pageCount += 1;
    } while (cursor);

    expect(pageCount).toBe(6);
    expect(chronological).toHaveLength(501);
    expect(chronological.map((message) => message.id)).toEqual(expected);
  });

  it("rejects message cursors reused across projects and conversations (#309)", async () => {
    const firstOwner = await owner();
    const firstPage = await adminResponse(new Request(`http://x/api/admin/conversations/${firstOwner.conversationId}?message_limit=1`), firstOwner.p, ["conversations", firstOwner.conversationId]);
    const cursor = (await firstPage.json()).messages_next_cursor as string;
    expect(cursor).toEqual(expect.any(String));

    const secondOwner = await owner();
    const crossProject = await adminResponse(new Request(`http://x/api/admin/conversations/${secondOwner.conversationId}?message_limit=1&message_cursor=${encodeURIComponent(cursor)}`), secondOwner.p, ["conversations", secondOwner.conversationId]);
    expect(crossProject.status).toBe(400);
    expect(await crossProject.json()).toMatchObject({ error: "invalid_cursor" });

    await handleTelegramWebhook(firstOwner.channelId, "whsecret", tgUpdate(555002, "A second conversation"));
    await drain();
    const [other] = await sql`SELECT id FROM conversations WHERE project_id = ${firstOwner.p.id} AND id <> ${firstOwner.conversationId} LIMIT 1`;
    expect(other).toBeTruthy();
    const crossConversation = await adminResponse(new Request(`http://x/api/admin/conversations/${other.id}?message_limit=1&message_cursor=${encodeURIComponent(cursor)}`), firstOwner.p, ["conversations", other.id]);
    expect(crossConversation.status).toBe(400);
    expect(await crossConversation.json()).toMatchObject({ error: "invalid_cursor" });
  });

  it("dashboard analytics and conversation queries reject invalid parameters (#291)", async () => {
    const { p } = await owner();
    for (const days of ["abc", "0", "91", "1.5", "-1"]) {
      const res = await adminResponse(new Request(`http://x/api/admin/analytics?days=${days}`), p, ["analytics"]);
      expect(res.status, days).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid_input" });
    }
    const analytics = await adminResponse(new Request("http://x/api/admin/analytics"), p, ["analytics"]);
    expect(analytics.status).toBe(200);
    for (const filter of ["unknown", "HUMAN", "archived"]) {
      const res = await adminResponse(new Request(`http://x/api/admin/conversations?filter=${filter}`), p, ["conversations"]);
      expect(res.status, filter).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid_input" });
    }
    const longSearch = "x".repeat(201);
    const oversized = await adminResponse(new Request(`http://x/api/admin/conversations?q=${longSearch}`), p, ["conversations"]);
    expect(oversized.status).toBe(400);
    const valid = await adminResponse(new Request("http://x/api/admin/conversations?filter=human&q=ana"), p, ["conversations"]);
    expect(valid.status).toBe(200);
  });

  it("accepts analytics and conversation query boundary values (#311, #312)", async () => {
    const { p } = await owner();
    for (const days of ["1", "90"]) {
      const res = await adminResponse(new Request(`http://x/api/admin/analytics?days=${days}`), p, ["analytics"]);
      expect(res.status, days).toBe(200);
    }
    expect((await adminResponse(new Request("http://x/api/admin/analytics"), p, ["analytics"])).status).toBe(200);

    for (const filter of ["all", "human", "leads", "unread", "test"]) {
      const res = await adminResponse(new Request(`http://x/api/admin/conversations?filter=${filter}`), p, ["conversations"]);
      expect(res.status, filter).toBe(200);
    }
    const maxSearch = await adminResponse(new Request(`http://x/api/admin/conversations?q=${"x".repeat(200)}`), p, ["conversations"]);
    expect(maxSearch.status).toBe(200);
    const tooLong = await adminResponse(new Request(`http://x/api/admin/conversations?q=${"x".repeat(201)}`), p, ["conversations"]);
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toMatchObject({ error: "invalid_input" });
  });

  it("rejects unknown fields on representative POST, PUT and PATCH dashboard writes (#313)", async () => {
    const { p } = await owner();
    const [lead] = await sql`SELECT id, status FROM leads WHERE project_id = ${p.id} LIMIT 1`;
    const patch = await adminResponse(new Request(`http://x/api/admin/leads/${lead.id}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "won", unexpected: true }),
    }), p, ["leads", lead.id]);
    expect(patch.status).toBe(400);
    expect(await patch.json()).toMatchObject({ error: "invalid_input" });
    const [after] = await sql`SELECT status FROM leads WHERE id = ${lead.id} AND project_id = ${p.id}`;
    expect(after.status).toBe(lead.status);

    const put = await adminResponse(new Request("http://x/api/admin/faq", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify([{ question: "Hours?", answer: "9 to 6", unexpected: true }]),
    }), p, ["faq"]);
    expect(put.status).toBe(400);
    expect(await put.json()).toMatchObject({ error: "invalid_input" });

    const post = await adminResponse(new Request("http://x/api/admin/integrations/tools", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "lookup_tool", description: "A valid description", url: "https://example.com/hook", method: "POST", unexpected: true }),
    }), p, ["integrations", "tools"]);
    expect(post.status).toBe(400);
    expect(await post.json()).toMatchObject({ error: "invalid_input" });
  });

  it("keeps lead pagination stable for equal timestamps and isolated by project (#314, #315)", async () => {
    const firstOwner = await owner();
    const timestamp = new Date("2099-01-01T00:00:00.000Z");
    await sql`UPDATE leads SET created_at = ${timestamp} WHERE project_id = ${firstOwner.p.id}`;
    await sql`INSERT INTO leads (project_id, conversation_id, name, request, created_at) VALUES
      (${firstOwner.p.id}, ${firstOwner.conversationId}, 'Tie 2', 'tie', ${timestamp}),
      (${firstOwner.p.id}, ${firstOwner.conversationId}, 'Tie 3', 'tie', ${timestamp})`;
    const expected = (await sql`SELECT id FROM leads WHERE project_id = ${firstOwner.p.id} ORDER BY created_at DESC, id DESC`).map((x) => x.id);
    const first = await (await v1(firstOwner.token, "GET", "leads?limit=1")).json();
    expect(first.items.map((x: { id: string }) => x.id)).toEqual(expected.slice(0, 1));
    const second = await (await v1(firstOwner.token, "GET", `leads?limit=1&cursor=${encodeURIComponent(first.next_cursor)}`)).json();
    const third = await (await v1(firstOwner.token, "GET", `leads?limit=1&cursor=${encodeURIComponent(second.next_cursor)}`)).json();
    expect([...first.items, ...second.items, ...third.items].map((x: { id: string }) => x.id)).toEqual(expected);
    expect(third.next_cursor).toBeNull();

    const secondOwner = await owner();
    const crossProject = await v1(secondOwner.token, "GET", `leads?limit=1&cursor=${encodeURIComponent(first.next_cursor)}`);
    expect(crossProject.status).toBe(400);
    expect(await crossProject.json()).toMatchObject({ error: "invalid_cursor" });
    const allFirstProjectPages = [first, second, third].flatMap((page) => page.items);
    expect(allFirstProjectPages.every((lead: { project_id: string }) => lead.project_id === firstOwner.p.id)).toBe(true);
  });

  it("rejects malformed, truncated and oversized pagination cursors (#325)", async () => {
    const { token } = await owner();
    const malformedJson = Buffer.from("{", "utf8").toString("base64url");
    for (const cursor of ["!", malformedJson, Buffer.from(JSON.stringify({ resource: "leads" })).toString("base64url")]) {
      const res = await v1(token, "GET", `leads?limit=1&cursor=${encodeURIComponent(cursor)}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid_cursor" });
    }
    const oversized = await v1(token, "GET", `leads?limit=1&cursor=${"a".repeat(513)}`);
    expect(oversized.status).toBe(400);
  });

  it("public endpoints return the documented shapes", async () => {
    conforms("Health", await (await healthGet()).json());
    conforms("Live", await (await liveGet()).json());
    conforms("Ready", await (await readyGet()).json());
    conforms("Serving", await (await servingGet()).json());
    conforms("Stats", await (await statsGet()).json());
    conforms("Captcha", await (await captchaGet()).json());
  });

  it("returns invalid_json for malformed dashboard write bodies without mutating data", async () => {
    const { p } = await owner();
    const [lead] = await sql`SELECT id, status FROM leads WHERE project_id = ${p.id} LIMIT 1`;
    const req = new Request(`http://x/api/admin/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: "{not-json",
    });
    const response = await adminResponse(req, p, ["leads", String(lead.id)]);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_json" });
    const [after] = await sql`SELECT status FROM leads WHERE id = ${lead.id} AND project_id = ${p.id}`;
    expect(after.status).toBe(lead.status);
  });

  it("rejects empty and unknown-only owner lead patches", async () => {
    const { p } = await owner();
    const [lead] = await sql`SELECT id, status FROM leads WHERE project_id = ${p.id} LIMIT 1`;
    expect(lead).toBeTruthy();
    for (const payload of [{}, { unexpected: true }]) {
      const res = await adminResponse(
        new Request(`http://x/api/admin/leads/${lead.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
        p,
        ["leads", String(lead.id)],
      );
      expect(res.status).toBe(400);
    }
    const [after] = await sql`SELECT status FROM leads WHERE id = ${lead.id} AND project_id = ${p.id}`;
    expect(after.status).toBe(lead.status);
  });

  it("the widget endpoint returns the documented settings", async () => {
    const { p } = await owner();
    const res = await adminResponse(new Request("http://x/api/admin/channels/web", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }), p, ["channels", "web"]);
    const key = (await res.json()).public_key as string;
    expect(key).toBeTruthy();
    const widget = await widgetGet(new Request(`http://x/api/widget/${key}`), { params: Promise.resolve({ key }) });
    expect(widget.status).toBe(200);
    conforms("WidgetState", await widget.json());
  });

  it("every dashboard read endpoint has a typed response, and real responses match it (#9)", async () => {
    const { p, conversationId } = await owner();
    await sql`INSERT INTO faq_items (project_id, question, answer, sort) VALUES (${p.id}, 'Where are you?', 'Almaty', 1)`;
    await sql`INSERT INTO knowledge_documents (project_id, kind, title, status, raw_text) VALUES (${p.id}, 'text', 'Notes', 'ready', 'hello')`;
    await sql`INSERT INTO notifications (project_id, kind, text) VALUES (${p.id}, 'lead', 'New lead')`;
    await sql`INSERT INTO webhooks (project_id, url, secret) VALUES (${p.id}, 'https://example.com/hook', 'sig')`;
    await sql`INSERT INTO custom_tools (project_id, name, description, url) VALUES (${p.id}, 'stock', 'Check stock', 'https://example.com/stock')`;
    await sql`INSERT INTO unanswered_questions (project_id, question) VALUES (${p.id}, 'Do you do weddings?')`;
    await adminResponse(new Request("http://x/api/admin/channels/web", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), p, ["channels", "web"]);
    const [msg] = await sql`SELECT id FROM messages WHERE project_id = ${p.id} AND direction = 'out' LIMIT 1`;

    const gets = ADMIN_ROUTE_KEYS.filter((k) => k.startsWith("GET ") && !/\/export(\.csv)?$/.test(k)); // file downloads, not JSON
    expect(gets.length).toBeGreaterThanOrEqual(25);
    for (const key of gets) {
      const route = key.slice(4);
      const specPath = "/api/admin/" + route.replace(/:id/g, "{id}");
      const response = (spec as { paths: Record<string, { get?: { responses: Record<string, { content?: { "application/json"?: { schema?: unknown } } }> } }> }).paths[specPath]?.get?.responses?.["200"];
      const documented = response?.content?.["application/json"]?.schema;
      expect(documented, `${key} has no JSON response in the spec`).toBeTruthy();
      expect(JSON.stringify(documented), `${key} is still an untyped object`).not.toBe('{"type":"object","additionalProperties":true}');
      const id = route.startsWith("messages") ? String(msg.id) : conversationId;
      const path = route.replace(":id", id);
      const res = await adminResponse(new Request(`http://x/api/admin/${path}`), p, path.split("/"));
      expect(res.status, key).toBe(200);
      const body = await res.json();
      const pointer = "spec#/paths/" + specPath.replace(/~/g, "~0").replace(/\//g, "~1") + "/get/responses/200/content/application~1json/schema";
      const validate = ajv.getSchema(pointer);
      expect(validate, `cannot resolve ${pointer}`).toBeTruthy();
      expect(validate!(body), `${key}: ${JSON.stringify(validate!.errors?.slice(0, 3))} in ${JSON.stringify(body).slice(0, 200)}`).toBe(true);
    }
  });

  it("the gate itself works: a response with a missing or renamed field fails validation", () => {
    expect(schema("ProjectResponse")({})).toBe(false);
    expect(schema("Lead")({ id: "x" })).toBe(false);
    expect(schema("Health")({ time: "2026-12-10T00:00:00Z", ai: "mock", database: "ok", status: "fine" })).toBe(false);
  });
});
