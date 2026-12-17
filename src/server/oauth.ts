import { createHash } from "node:crypto";
import { randomSecret, safeEqual } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import { clientIp, HttpError } from "./http";
import { audit, requireProject, type Project } from "./projects";
import { rateLimit } from "./ratelimit";

/**
 * OAuth 2.1 authorization server for the MCP connector (#357), following the MCP authorization spec (2025-06-18):
 * protected-resource metadata (RFC 9728), authorization-server metadata (RFC 8414), dynamic client registration
 * (RFC 7591), authorization code with PKCE S256 only, refresh tokens rotated on every use.
 *
 * The owner proves who they are the way the rest of SlotFlow does, with the bot's admin token: the consent page offers
 * the bots saved in the browser or takes a pasted admin link. The access token it leads to opens only /api/mcp.
 */

const CODE_TTL_S = 10 * 60;
const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_S = 30 * 24 * 60 * 60;
const ACCESS_PREFIX = "sfa_";
const REFRESH_PREFIX = "sfr_";
const OAUTH_SCOPE = "mcp";

const base = () => env.appUrl.replace(/\/$/, "");
const mcpResource = () => `${base()}/api/mcp`;
const resourceMetadataUrl = () => `${base()}/.well-known/oauth-protected-resource/api/mcp`;

const hash = (kind: string, value: string) => createHash("sha256").update(`slotflow-oauth-${kind}:${value}`).digest("hex");

/** RFC 6749 error: `{ error, error_description }`. */
export class OAuthError extends Error {
  constructor(public status: number, public code: string, description: string) {
    super(description);
  }
  toResponse() {
    const headers: Record<string, string> = { "Cache-Control": "no-store", ...CORS };
    if (this.status === 401) headers["WWW-Authenticate"] = 'Basic realm="oauth"';
    return Response.json({ error: this.code, error_description: this.message }, { status: this.status, headers });
  }
}

/** Discovery and token endpoints are called by connector backends and, for some clients, from a browser: no cookies are used. */
export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version" };

export function protectedResourceMetadata() {
  return {
    resource: mcpResource(),
    authorization_servers: [base()],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "SlotFlow",
  };
}

export function authorizationServerMetadata() {
  return {
    issuer: base(),
    authorization_endpoint: `${base()}/oauth/authorize`,
    token_endpoint: `${base()}/api/oauth/token`,
    registration_endpoint: `${base()}/api/oauth/register`,
    scopes_supported: [OAUTH_SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256"],
  };
}

/** The 401 an MCP client gets without a valid token tells it where to start OAuth (RFC 9728 section 5.1). */
export function mcpChallenge(res: Response): Response {
  if (res.status !== 401) return res;
  const headers = new Headers(res.headers);
  headers.set("WWW-Authenticate", `Bearer resource_metadata="${resourceMetadataUrl()}"`);
  return new Response(res.body, { status: 401, headers });
}

// ---------------------------------------------------------------- registration

/** https anywhere; plain http only for a client on this machine (native apps, local development). */
function validRedirectUri(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 2000) return false;
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

/** The registration request, checked against what this server supports (RFC 7591 section 2). */
function parseRegistration(body: unknown) {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(validRedirectUri)) {
    throw new OAuthError(400, "invalid_redirect_uri", "redirect_uris must be 1-10 https URLs (http only for localhost)");
  }
  const grants = Array.isArray(b.grant_types) ? b.grant_types : ["authorization_code"];
  if (!grants.every((g) => g === "authorization_code" || g === "refresh_token")) throw new OAuthError(400, "invalid_client_metadata", "Only authorization_code and refresh_token are supported");
  const types = Array.isArray(b.response_types) ? b.response_types : ["code"];
  if (!types.every((t) => t === "code")) throw new OAuthError(400, "invalid_client_metadata", "Only the code response type is supported");
  const requested = typeof b.token_endpoint_auth_method === "string" ? b.token_endpoint_auth_method : "none";
  if (!["none", "client_secret_post", "client_secret_basic"].includes(requested)) throw new OAuthError(400, "invalid_client_metadata", "Unsupported token_endpoint_auth_method");
  const name = typeof b.client_name === "string" ? b.client_name.trim().slice(0, 100) : "";
  return { uris: uris as string[], requested, name };
}

export async function registerClient(req: Request, body: unknown) {
  const rl = await rateLimit(`oauth-register:${clientIp(req)}`, 20, 3600);
  if (!rl.ok) throw new OAuthError(429, "too_many_requests", "Too many registrations, try again later");
  const { uris, requested, name } = parseRegistration(body);
  const id = `sfc_${randomSecret(18)}`;
  const secret = requested === "none" ? null : `sfs_${randomSecret(32)}`;
  await sql`INSERT INTO oauth_clients (id, name, redirect_uris, secret_hash) VALUES (${id}, ${name}, ${uris}, ${secret ? hash("secret", secret) : null})`;
  return {
    client_id: id,
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: requested,
    scope: OAUTH_SCOPE,
  };
}

interface Client {
  id: string;
  name: string;
  redirect_uris: string[];
  secret_hash: string | null;
}

async function findClient(id: unknown): Promise<Client | null> {
  if (typeof id !== "string" || !/^sfc_[A-Za-z0-9_-]{10,60}$/.test(id)) return null;
  const [c] = await sql`SELECT id, name, redirect_uris, secret_hash FROM oauth_clients WHERE id = ${id}`;
  return (c as unknown as Client) ?? null;
}

// ---------------------------------------------------------------- authorization (consent page)

export interface AuthorizeParams {
  client_id?: string;
  redirect_uri?: string;
  response_type?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  scope?: string;
  resource?: string;
}

const sameResource = (r: string) => r.replace(/\/+$/, "") === mcpResource() || r.replace(/\/+$/, "") === base();

/**
 * Checks an authorization request. The client and its redirect URI are checked first: when either is wrong the page
 * shows an error and never redirects (RFC 6749 section 4.1.2.1). Any other problem goes back to the client as `error`.
 */
export async function checkAuthorizeRequest(q: AuthorizeParams): Promise<{ client: Client; error?: { code: string; description: string } }> {
  const client = await findClient(q.client_id);
  if (!client) throw new HttpError(400, "invalid_client", "Unknown client_id");
  if (!q.redirect_uri || !client.redirect_uris.includes(q.redirect_uri)) throw new HttpError(400, "invalid_redirect_uri", "redirect_uri is not registered for this client");
  if (q.response_type !== "code") return { client, error: { code: "unsupported_response_type", description: "response_type must be code" } };
  if (q.code_challenge_method !== "S256" || !q.code_challenge || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge)) {
    return { client, error: { code: "invalid_request", description: "PKCE with code_challenge_method=S256 is required" } };
  }
  if (q.resource && !sameResource(q.resource)) return { client, error: { code: "invalid_target", description: "Unknown resource" } };
  return { client };
}

function redirectWith(redirectUri: string, params: Record<string, string | undefined>) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.toString();
}

/**
 * The owner's answer on the consent page. `token` is the bot's admin token (sent as X-Admin-Token, like the dashboard).
 * Returns where the browser goes next: the client's redirect URI with a code, or with `error=access_denied`.
 */
export async function decideAuthorization(req: Request, q: AuthorizeParams & { approve?: boolean }) {
  const rl = await rateLimit(`oauth-authorize:${clientIp(req)}`, 30, 600);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  const { client, error } = await checkAuthorizeRequest(q);
  const redirectUri = q.redirect_uri as string;
  if (error) return { redirect: redirectWith(redirectUri, { error: error.code, error_description: error.description, state: q.state }) };
  if (!q.approve) return { redirect: redirectWith(redirectUri, { error: "access_denied", state: q.state }) };
  const p = await requireProject(req);
  const code = randomSecret(32);
  await sql`DELETE FROM oauth_codes WHERE expires_at < now()`;
  await sql`INSERT INTO oauth_codes (code_hash, client_id, project_id, redirect_uri, code_challenge, expires_at)
    VALUES (${hash("code", code)}, ${client.id}, ${p.id}, ${redirectUri}, ${q.code_challenge as string}, ${new Date(Date.now() + CODE_TTL_S * 1000)})`;
  await audit(p.id, "owner", "oauth.authorized", { client_id: client.id, client_name: client.name });
  return { redirect: redirectWith(redirectUri, { code, state: q.state, iss: base() }) };
}

// ---------------------------------------------------------------- token endpoint

function clientCredentials(req: Request, form: Record<string, string>) {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const raw = Buffer.from(auth.slice(6), "base64").toString("utf8");
    const i = raw.indexOf(":");
    if (i > 0) return { id: decodeURIComponent(raw.slice(0, i)), secret: decodeURIComponent(raw.slice(i + 1)) };
  }
  return { id: form.client_id, secret: form.client_secret };
}

async function authenticateClient(req: Request, form: Record<string, string>): Promise<Client> {
  const cred = clientCredentials(req, form);
  const client = await findClient(cred.id);
  if (!client) throw new OAuthError(401, "invalid_client", "Unknown client");
  if (client.secret_hash && !(cred.secret && safeEqual(hash("secret", cred.secret), client.secret_hash))) throw new OAuthError(401, "invalid_client", "Client authentication failed");
  return client;
}

async function issueTokens(clientId: string, projectId: string) {
  const access = ACCESS_PREFIX + randomSecret(32);
  const refresh = REFRESH_PREFIX + randomSecret(32);
  await sql`INSERT INTO oauth_tokens (client_id, project_id, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
    VALUES (${clientId}, ${projectId}, ${hash("access", access)}, ${hash("refresh", refresh)}, ${new Date(Date.now() + ACCESS_TTL_S * 1000)}, ${new Date(Date.now() + REFRESH_TTL_S * 1000)})`;
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: OAUTH_SCOPE };
}

const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

async function codeGrant(client: Client, form: Record<string, string>) {
  if (!form.code || !form.code_verifier) throw new OAuthError(400, "invalid_request", "code and code_verifier are required");
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(form.code_verifier)) throw new OAuthError(400, "invalid_request", "Malformed code_verifier");
  if (form.resource && !sameResource(form.resource)) throw new OAuthError(400, "invalid_target", "Unknown resource");
  // Deleting while reading makes the code single-use even under concurrent requests.
  const [c] = await sql`DELETE FROM oauth_codes WHERE code_hash = ${hash("code", form.code)} RETURNING client_id, project_id, redirect_uri, code_challenge, expires_at`;
  if (!c || c.client_id !== client.id || new Date(c.expires_at) < new Date()) throw new OAuthError(400, "invalid_grant", "Invalid or expired code");
  if (form.redirect_uri !== c.redirect_uri) throw new OAuthError(400, "invalid_grant", "redirect_uri does not match");
  if (!safeEqual(s256(form.code_verifier), c.code_challenge)) throw new OAuthError(400, "invalid_grant", "PKCE verification failed");
  return issueTokens(client.id, c.project_id);
}

async function refreshGrant(client: Client, form: Record<string, string>) {
  if (!form.refresh_token) throw new OAuthError(400, "invalid_request", "refresh_token is required");
  const [t] = await sql`DELETE FROM oauth_tokens WHERE refresh_hash = ${hash("refresh", form.refresh_token)} AND client_id = ${client.id} RETURNING project_id, refresh_expires_at`;
  if (!t || new Date(t.refresh_expires_at) < new Date()) throw new OAuthError(400, "invalid_grant", "Invalid or expired refresh token");
  return issueTokens(client.id, t.project_id);
}

export async function exchangeToken(req: Request, form: Record<string, string>) {
  const rl = await rateLimit(`oauth-token:${clientIp(req)}`, 60, 60);
  if (!rl.ok) throw new OAuthError(429, "too_many_requests", "Too many requests");
  const client = await authenticateClient(req, form);
  if (form.grant_type === "authorization_code") return codeGrant(client, form);
  if (form.grant_type === "refresh_token") return refreshGrant(client, form);
  throw new OAuthError(400, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
}

// ---------------------------------------------------------------- the MCP endpoint

/** The bot behind an MCP request: an OAuth access token, or (as before) the admin token itself. */
export async function requireMcpProject(req: Request): Promise<Project> {
  const auth = req.headers.get("authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (bearer.startsWith(ACCESS_PREFIX)) {
    const [p] = await sql`SELECT p.* FROM oauth_tokens t JOIN projects p ON p.id = t.project_id
      WHERE t.access_hash = ${hash("access", bearer)} AND t.access_expires_at > now()`;
    if (p) return p as unknown as Project;
  }
  return requireProject(req);
}
