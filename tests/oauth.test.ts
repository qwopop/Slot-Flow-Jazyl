import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as authorizePost, GET as authorizeGet } from "@/app/api/oauth/authorize/route";
import { GET as metadataGet } from "@/app/api/oauth/metadata/route";
import { GET as resourceGet } from "@/app/api/oauth/protected-resource/route";
import { POST as registerPost } from "@/app/api/oauth/register/route";
import { POST as tokenPost } from "@/app/api/oauth/token/route";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { dispatchAdmin } from "@/server/admin-api";
import { closeSql, sql } from "@/server/db";
import { getProject, requireProject, rotateAdminToken } from "@/server/projects";
import { makeProject, resetDb } from "./helpers";

// #357: ChatGPT's connector form offers only "no authentication" or OAuth, so the MCP endpoint needs an OAuth server.
afterAll(closeSql);
beforeEach(resetDb);

const APP = "https://slotflow.test";
const REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
const b64url = (b: Buffer) => b.toString("base64url");

function pkce() {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) };
}

async function register(body: Record<string, unknown> = {}) {
  const res = await registerPost(new Request(`${APP}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [REDIRECT], ...body }) }));
  return { status: res.status, data: await res.json() };
}

function authorizeBody(clientId: string, challenge: string, extra: Record<string, unknown> = {}) {
  return { client_id: clientId, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: `${APP}/api/mcp`, approve: true, ...extra };
}

async function decide(body: Record<string, unknown>, adminToken?: string) {
  const res = await authorizePost(new Request(`${APP}/api/oauth/authorize`, { method: "POST", headers: { "content-type": "application/json", ...(adminToken ? { "x-admin-token": adminToken } : {}) }, body: JSON.stringify(body) }));
  return { status: res.status, data: await res.json() };
}

async function token(form: Record<string, string>, headers: Record<string, string> = {}) {
  const res = await tokenPost(new Request(`${APP}/api/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(form).toString() }));
  return { status: res.status, data: await res.json() };
}

function mcp(bearer: string | null, body: unknown = { jsonrpc: "2.0", id: 1, method: "tools/list" }) {
  return mcpPost(new Request(`${APP}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) }));
}

/** Registration, consent and code exchange, as a connector does it. */
async function connect(adminToken: string) {
  const { data: client } = await register();
  const { verifier, challenge } = pkce();
  const { data } = await decide(authorizeBody(client.client_id, challenge), adminToken);
  const code = new URL(data.redirect).searchParams.get("code")!;
  const { data: tokens } = await token({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT, client_id: client.client_id });
  return { client, tokens };
}

describe("MCP OAuth discovery (#357)", () => {
  it("a 401 from the MCP endpoint points to the protected-resource metadata", async () => {
    const res = await mcp(null);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${APP}/.well-known/oauth-protected-resource/api/mcp"`);
  });

  it("publishes resource and authorization-server metadata with PKCE S256 and dynamic registration", async () => {
    const r = await (await resourceGet()).json();
    expect(r).toMatchObject({ resource: `${APP}/api/mcp`, authorization_servers: [APP] });
    const m = await (await metadataGet()).json();
    expect(m).toMatchObject({
      issuer: APP,
      authorization_endpoint: `${APP}/oauth/authorize`,
      token_endpoint: `${APP}/api/oauth/token`,
      registration_endpoint: `${APP}/api/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      response_types_supported: ["code"],
    });
  });
});

describe("MCP OAuth flow (#357)", () => {
  it("register -> consent -> code -> token -> tools/list, then refresh with rotation", async () => {
    const { token: adminToken } = await makeProject();
    const { client, tokens } = await connect(adminToken);
    expect(client.client_id).toMatch(/^sfc_/);
    expect(client.client_secret).toBeUndefined();
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "mcp" });

    const list = await mcp(tokens.access_token);
    expect(list.status).toBe(200);
    expect((await list.json()).result.tools.length).toBeGreaterThan(5);

    const { status, data: next } = await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id });
    expect(status).toBe(200);
    expect(next.access_token).not.toBe(tokens.access_token);
    expect((await mcp(next.access_token)).status).toBe(200);
    expect((await mcp(tokens.access_token)).status).toBe(401); // the old access token went with the rotation
    expect((await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id })).data.error).toBe("invalid_grant");
  });

  it("the consent page learns the client's name and the redirect carries state and issuer", async () => {
    const { token: adminToken } = await makeProject();
    const { data: client } = await register();
    const { challenge } = pkce();
    const q = new URLSearchParams({ client_id: client.client_id, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" });
    expect(await (await authorizeGet(new Request(`${APP}/api/oauth/authorize?${q}`))).json()).toEqual({ client_name: "ChatGPT", error: null });
    const { data } = await decide(authorizeBody(client.client_id, challenge), adminToken);
    const url = new URL(data.redirect);
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("iss")).toBe(APP);
  });

  it("deny sends access_denied back to the client without needing a token", async () => {
    const { data: client } = await register();
    const { data } = await decide(authorizeBody(client.client_id, pkce().challenge, { approve: false }));
    expect(new URL(data.redirect).searchParams.get("error")).toBe("access_denied");
  });

  it("a confidential client must authenticate at the token endpoint", async () => {
    const { token: adminToken } = await makeProject();
    const { data: client } = await register({ token_endpoint_auth_method: "client_secret_basic" });
    expect(client.client_secret).toMatch(/^sfs_/);
    const { verifier, challenge } = pkce();
    const code = new URL((await decide(authorizeBody(client.client_id, challenge), adminToken)).data.redirect).searchParams.get("code")!;
    const form = { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT };
    expect((await token({ ...form, client_id: client.client_id })).status).toBe(401);
    const basic = Buffer.from(`${client.client_id}:${client.client_secret}`).toString("base64");
    expect((await token(form, { authorization: `Basic ${basic}` })).status).toBe(200);
  });
});

describe("MCP OAuth: what is refused (#357)", () => {
  it("registration needs https redirect URIs (http only for localhost)", async () => {
    expect((await register({ redirect_uris: ["http://evil.example/cb"] })).status).toBe(400);
    expect((await register({ redirect_uris: ["javascript:alert(1)"] })).status).toBe(400);
    expect((await register({ redirect_uris: [] })).status).toBe(400);
    expect((await register({ redirect_uris: ["http://localhost:6274/oauth/callback"] })).status).toBe(201);
  });

  it("an unregistered redirect URI or unknown client never gets a redirect", async () => {
    const { token: adminToken } = await makeProject();
    const { data: client } = await register();
    expect((await decide(authorizeBody(client.client_id, pkce().challenge, { redirect_uri: "https://evil.example/cb" }), adminToken)).status).toBe(400);
    expect((await decide(authorizeBody("sfc_unknownclient1234", pkce().challenge), adminToken)).status).toBe(400);
  });

  it("approving needs a valid admin token", async () => {
    const { data: client } = await register();
    expect((await decide(authorizeBody(client.client_id, pkce().challenge), "a".repeat(43))).status).toBe(401);
    expect((await decide(authorizeBody(client.client_id, pkce().challenge))).status).toBe(401);
  });

  it("PKCE is required and checked; a code works once, for its own client and redirect URI", async () => {
    const { token: adminToken } = await makeProject();
    const { data: client } = await register();
    const { data: other } = await register();
    const plain = await decide(authorizeBody(client.client_id, "x".repeat(43), { code_challenge_method: "plain" }), adminToken);
    expect(new URL(plain.data.redirect).searchParams.get("error")).toBe("invalid_request");

    const { verifier, challenge } = pkce();
    const getCode = async () => new URL((await decide(authorizeBody(client.client_id, challenge), adminToken)).data.redirect).searchParams.get("code")!;
    const base = { grant_type: "authorization_code", code_verifier: verifier, redirect_uri: REDIRECT, client_id: client.client_id };

    expect((await token({ ...base, code: await getCode(), code_verifier: b64url(randomBytes(32)) })).data.error).toBe("invalid_grant");
    expect((await token({ ...base, code: await getCode(), client_id: other.client_id })).data.error).toBe("invalid_grant");
    expect((await token({ ...base, code: await getCode(), redirect_uri: `${REDIRECT}/x` })).data.error).toBe("invalid_grant");

    const code = await getCode();
    expect((await token({ ...base, code })).status).toBe(200);
    expect((await token({ ...base, code })).data.error).toBe("invalid_grant");
  });

  it("an expired code is refused", async () => {
    const { token: adminToken } = await makeProject();
    const { data: client } = await register();
    const { verifier, challenge } = pkce();
    const code = new URL((await decide(authorizeBody(client.client_id, challenge), adminToken)).data.redirect).searchParams.get("code")!;
    await sql`UPDATE oauth_codes SET expires_at = now() - interval '1 second'`;
    expect((await token({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: REDIRECT, client_id: client.client_id })).data.error).toBe("invalid_grant");
  });

  it("an OAuth token opens only the MCP endpoint, and only for its own bot", async () => {
    const { token: adminA, project: a } = await makeProject();
    const { project: b } = await makeProject();
    const { tokens } = await connect(adminA);
    const stats = await (await mcp(tokens.access_token, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_settings", arguments: {} } })).json();
    expect(JSON.stringify(stats)).toContain("Smile Dental");
    const [grant] = await sql`SELECT project_id FROM oauth_tokens`;
    expect(grant.project_id).toBe(a.id);
    expect(grant.project_id).not.toBe(b.id);
    // The dashboard API does not accept it.
    await expect(requireProject(new Request(`${APP}/api/admin/project`, { headers: { authorization: `Bearer ${tokens.access_token}` } }))).rejects.toMatchObject({ status: 401 });
    const pa = (await getProject(a.id))!;
    expect((await dispatchAdmin(new Request(`${APP}/api/admin/project`), pa, ["project"])).status).toBe(200); // sanity: the admin path itself still works
  });

  it("an expired access token is refused with the OAuth challenge", async () => {
    const { token: adminToken } = await makeProject();
    const { tokens } = await connect(adminToken);
    await sql`UPDATE oauth_tokens SET access_expires_at = now() - interval '1 second'`;
    const res = await mcp(tokens.access_token);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("rotating the admin token ends every OAuth grant of the bot", async () => {
    const { token: adminToken, project } = await makeProject();
    const { client, tokens } = await connect(adminToken);
    await rotateAdminToken(project.id);
    expect((await mcp(tokens.access_token)).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id })).data.error).toBe("invalid_grant");
  });

  it("the admin token keeps working as a bearer token (Claude, scripts)", async () => {
    const { token: adminToken } = await makeProject();
    expect((await mcp(adminToken)).status).toBe(200);
  });
});
