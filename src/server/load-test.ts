/**
 * Load-test mode (#37): one switch, LOAD_TEST_MODE=true, for the environment the load tests run against.
 *
 * - The offline mock LLM answers every request (no metered API calls), after a delay like a real model's.
 * - Outbound HTTP to Telegram, Meta, CRMs, Google and LLM providers is answered by in-process fakes with realistic
 *   latency; any other public host also gets a fake answer, so a test can never message a real person or spend money.
 *   Cluster-internal and private hosts (the app itself, the OTel Collector) are reached as normal.
 * - The `x-load-test-client` header is the client's identity for per-IP limits, so thousands of virtual users from
 *   one load generator behave like thousands of visitors instead of one address being throttled.
 *
 * Refused on the production deployment (DEPLOY_ENV=prod): the process does not start.
 */
import { isIP } from "node:net";
import { log } from "./logger";
import { isPrivateAddress } from "./safe-fetch";

export function loadTestMode(): boolean {
  const v = process.env.LOAD_TEST_MODE;
  return v === "true" || v === "1";
}

function ms(name: string, def: number): number {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== "" && Number.isFinite(n) && n >= 0 ? n : def;
}

/** A delay around `base` (plus or minus half), like a real network or model call. */
export function jittered(base: number): Promise<void> {
  const d = base > 0 ? base * (0.5 + Math.random()) : 0;
  return new Promise((r) => setTimeout(r, d));
}

export const llmLatencyMs = () => ms("LOAD_TEST_LLM_LATENCY_MS", 900);
const fakeLatencyMs = () => ms("LOAD_TEST_FAKE_LATENCY_MS", 150);

/** Header a load generator sets per virtual user; honoured only in load-test mode. */
export function loadTestClientId(req: Request): string | null {
  if (!loadTestMode()) return null;
  const v = req.headers.get("x-load-test-client");
  return v && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? `lt-${v}` : null;
}

export function assertLoadTestAllowed(env: NodeJS.ProcessEnv = process.env) {
  const on = env.LOAD_TEST_MODE === "true" || env.LOAD_TEST_MODE === "1";
  if (on && env.DEPLOY_ENV === "prod") {
    throw new Error("LOAD_TEST_MODE is refused on the production deployment (DEPLOY_ENV=prod)");
  }
}

type Service = "telegram" | "meta" | "amocrm" | "bitrix24" | "google" | "llm" | "other";

function serviceOf(host: string): Service {
  if (host === "api.telegram.org") return "telegram";
  if (/(^|\.)graph\.(facebook|instagram)\.com$/.test(host)) return "meta";
  if (/(^|\.)(amocrm\.(ru|com)|kommo\.com)$/.test(host)) return "amocrm";
  if (/(^|\.)bitrix24\.[a-z.]+$/.test(host)) return "bitrix24";
  if (/(^|\.)(openai\.com|openrouter\.ai|groq\.com)$/.test(host) || host === "generativelanguage.googleapis.com") return "llm";
  if (/(^|\.)(googleapis\.com|script\.google\.com|script\.googleusercontent\.com)$/.test(host)) return "google";
  return "other";
}

/** Hosts the fakes never touch: this app, the cluster and private networks (the database is not HTTP anyway). */
function isInternal(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, "");
  if (isIP(bare) !== 0) return isPrivateAddress(bare);
  return bare === "localhost" || bare.endsWith(".localhost") || bare.endsWith(".local") || bare.endsWith(".svc") || !bare.includes(".");
}

let seq = 1000;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function telegramReply(path: string, body: Record<string, unknown>): Response {
  // /bot<token>/<method>; the numeric part of the token is the bot id, so every seeded bot is a different bot.
  const m = /^\/bot(\d+):[^/]+\/(\w+)$/.exec(path);
  const botId = Number(m?.[1] ?? 1);
  const method = m?.[2] ?? "";
  if (method === "getMe") return json({ ok: true, result: { id: botId, is_bot: true, first_name: "Load test", username: `loadtest_${botId}_bot` } });
  if (method === "getUpdates") return json({ ok: true, result: [] });
  if (method === "getWebhookInfo") return json({ ok: true, result: { url: "", pending_update_count: 0 } });
  if (method === "getFile") return json({ ok: true, result: { file_id: "fake", file_path: "fake/file" } });
  if (/^(send|copy|forward)/.test(method))
    return json({ ok: true, result: { message_id: ++seq, date: Math.floor(Date.now() / 1000), chat: { id: body.chat_id ?? 0 } } });
  return json({ ok: true, result: true });
}

function amoReply(path: string, method: string): Response {
  if (path.endsWith("/leads/pipelines"))
    return json({ _embedded: { pipelines: [{ id: 1, name: "Main", is_main: true, _embedded: { statuses: [{ id: 10, name: "New", sort: 10, type: 0 }] } }] } });
  if (method === "POST" && path.endsWith("/contacts")) return json({ _embedded: { contacts: [{ id: ++seq }] } });
  if (method === "POST" && path.endsWith("/leads")) return json({ _embedded: { leads: [{ id: ++seq }] } });
  if (path.endsWith("/account")) return json({ id: 1, name: "Load test", subdomain: "loadtest" });
  return json({});
}

function bitrixReply(path: string): Response {
  const methodName = path.split("/").filter(Boolean).pop()?.replace(/\.json$/, "") ?? "";
  if (/\.add$/.test(methodName)) return json({ result: ++seq });
  if (/\.(list|fields)$/.test(methodName)) return json({ result: [] });
  return json({ result: true });
}

function fakeResponse(service: Service, url: URL, method: string, body: Record<string, unknown>): Response {
  switch (service) {
    case "telegram":
      return telegramReply(url.pathname, body);
    case "meta":
      // One shape that satisfies WhatsApp Cloud (messages[].id) and Messenger / Instagram (message_id) senders.
      return json({ messaging_product: "whatsapp", messages: [{ id: `wamid.fake.${++seq}` }], message_id: `m_fake_${seq}`, recipient_id: "fake", id: `fake_${seq}`, success: true });
    case "amocrm":
      return amoReply(url.pathname, method);
    case "bitrix24":
      return bitrixReply(url.pathname);
    case "google":
      return json({ ok: true, row: ++seq });
    case "llm":
      // The mock provider is forced in load-test mode; reaching a real model here is a configuration bug, never a cost.
      return json({ error: { message: "LLM providers are blocked in load-test mode" } }, 503);
    default:
      return json({ ok: true });
  }
}

const counts = new Map<Service, number>();
/** Fake calls answered so far, per service (for tests and the end-of-run log). */
export function fakeCallCounts(): Record<string, number> {
  return Object.fromEntries(counts);
}

let realFetch: typeof fetch | null = null;

/** Wrap global fetch so external calls are answered by the fakes. Idempotent. */
export function installOutboundFakes() {
  if (realFetch) return;
  const real = globalThis.fetch;
  realFetch = real;
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (isInternal(url.hostname)) return real(input, init);
    const service = serviceOf(url.hostname);
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    let body: Record<string, unknown> = {};
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        body = {};
      }
    }
    counts.set(service, (counts.get(service) ?? 0) + 1);
    await jittered(fakeLatencyMs());
    return fakeResponse(service, url, method, body);
  };
}

/** Restore the real fetch (tests). */
export function uninstallOutboundFakes() {
  if (realFetch) globalThis.fetch = realFetch;
  realFetch = null;
  counts.clear();
}

/** Called once per process (web and worker) at start-up. Throws on the production deployment. */
export function startLoadTestMode() {
  assertLoadTestAllowed();
  if (!loadTestMode()) return;
  installOutboundFakes();
  log.warn("load-test mode: mock LLM and fake outbound APIs", { llm_latency_ms: llmLatencyMs(), fake_latency_ms: fakeLatencyMs() });
}
