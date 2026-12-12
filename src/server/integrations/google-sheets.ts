import { resilientFetch } from "../resilience";
import { decrypt, encrypt, randomSecret } from "../crypto";
import { sql } from "../db";
import { HttpError } from "../http";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { enqueue } from "../queue";
import { audit, getProject } from "../projects";
import { zonedParts } from "../time";
import { sheetsScript } from "./sheets-script";

/**
 * Google Sheets without any Google Cloud setup: the owner deploys a small Apps Script from their own spreadsheet
 * (see sheets-script.ts) and gives us its web app address. Each lead is sent there when it is created and again
 * whenever it changes (name, phone, status ...), so the sheet always matches the dashboard. Test-chat leads are not sent.
 */

// Only Google's own Apps Script addresses are accepted: the owner cannot point this at an arbitrary server.
const SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+\/|macros\/)s\/[A-Za-z0-9_-]{10,200}\/exec$/;
const REDIRECT_HOST_RE = /^(script\.google\.com|[a-z0-9-]+\.googleusercontent\.com)$/i;

type SheetsFetch = (url: string, init?: RequestInit) => Promise<Response>;
let sheetsFetch: SheetsFetch = (url, init) => fetch(url, init);
/** Tests replace the HTTP client to talk to a fake Apps Script. */
export function setSheetsFetch(f: SheetsFetch | null) {
  sheetsFetch = f ?? ((url, init) => fetch(url, init));
}

export const isScriptUrl = (u: string) => SCRIPT_URL_RE.test(u);

// ---------- talking to the script ----------

interface ScriptReply {
  ok: boolean;
  error?: string;
  updated?: boolean;
}

/** POST to the web app. Apps Script answers with a redirect to the result page, which must be fetched with GET. */
async function callScript(url: string, payload: Record<string, unknown>): Promise<ScriptReply> {
  if (!isScriptUrl(url)) throw new Error("sheets_bad_url");
  let target = url;
  let init: RequestInit = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) };
  for (let hop = 0; hop < 4; hop++) {
    const res = await resilientFetch(sheetsFetch, target, { ...init, redirect: "manual" }, { timeoutMs: 25_000, idempotent: true }); // upsert is keyed by lead id, ping reads only
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = new URL(loc, target);
      if (next.protocol !== "https:" || !REDIRECT_HOST_RE.test(next.hostname)) throw new Error("sheets_unexpected_redirect");
      target = next.toString();
      if (res.status !== 307 && res.status !== 308) init = { method: "GET" };
      continue;
    }
    const text = (await res.text()).slice(0, 4000);
    let data: ScriptReply;
    try {
      data = JSON.parse(text);
    } catch {
      // A Google sign-in or error page: the deployment is not open to "Anyone", or it is an old version.
      throw new Error("sheets_not_a_script_reply");
    }
    if (!res.ok || typeof data.ok !== "boolean") throw new Error(`sheets_http_${res.status}`);
    return data;
  }
  throw new Error("sheets_too_many_redirects");
}

const messageOf = (e: unknown) => (e as Error).message || "sheets_error";

// ---------- rows ----------

export const CHANNEL_LABELS: Record<string, string> = { telegram: "Telegram", whatsapp: "WhatsApp", whatsapp_qr: "WhatsApp", instagram: "Instagram", messenger: "Messenger", viber: "Viber", web: "Website", email: "Email" };

interface LeadRow {
  id: string;
  created_at: Date;
  name: string | null;
  phone: string | null;
  request: string | null;
  status: string;
  fields: Record<string, unknown> | null;
  channel: string | null;
}

/** The extra fields the bot collected (e.g. service, date) as one readable line. */
export function leadDetails(fields: Record<string, unknown> | null | undefined): string {
  return Object.entries(fields ?? {})
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join("; ")
    .slice(0, 500);
}

export function buildSheetRow(lead: LeadRow, timezone: string, locale: Locale): string[] {
  const z = zonedParts(new Date(lead.created_at), timezone);
  const p2 = (n: number) => String(n).padStart(2, "0");
  const statuses = getDict(locale).dash.leads.statuses as Record<string, string>;
  const details = leadDetails(lead.fields);
  return [lead.id, `${z.year}-${p2(z.month)}-${p2(z.day)} ${p2(z.hour)}:${p2(z.minute)}`, lead.name ?? "", lead.phone ?? "", lead.request ?? "", statuses[lead.status] ?? lead.status, CHANNEL_LABELS[lead.channel ?? ""] ?? lead.channel ?? "", details];
}

// ---------- storage: secret and address are encrypted at rest (#6) ----------

const isEncrypted = (v: string) => v.startsWith("v1.");

/** Reads the project's Sheets settings decrypted. Rows saved in clear text before encryption existed still work and are encrypted on first read. */
async function loadSheets(projectId: string, opts: { connectedOnly?: boolean } = {}) {
  const [g] = await sql`SELECT secret, url, last_error, last_sync_at, synced_count FROM google_sheets WHERE project_id = ${projectId}`;
  if (!g || (opts.connectedOnly && !g.url)) return null;
  if (!isEncrypted(g.secret) || (g.url && !isEncrypted(g.url))) {
    await sql`UPDATE google_sheets SET secret = ${isEncrypted(g.secret) ? g.secret : encrypt(g.secret)}, url = ${g.url && !isEncrypted(g.url) ? encrypt(g.url) : g.url}
      WHERE project_id = ${projectId}`;
    return { ...g, secret: g.secret as string, url: g.url as string | null } as SheetsRow;
  }
  return { ...g, secret: decrypt(g.secret), url: g.url ? decrypt(g.url) : null } as SheetsRow;
}
type SheetsRow = { secret: string; url: string | null; last_error: string | null; last_sync_at: string | null; synced_count: number };

/** Worker job: send one lead's current state to the sheet. Throws on failure so the queue retries. */
export async function syncLeadToSheet(payload: { projectId: string; leadId: string }) {
  const g = await loadSheets(payload.projectId, { connectedOnly: true });
  if (!g) return;
  const [lead] = await sql`SELECT l.id, l.created_at, l.name, l.phone, l.request, l.status, l.fields, c.channel, c.is_test
    FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id WHERE l.id = ${payload.leadId} AND l.project_id = ${payload.projectId}`;
  if (!lead || lead.is_test) return;
  const p = await getProject(payload.projectId);
  if (!p) return;
  try {
    const r = await callScript(g.url!, { secret: g.secret, action: "upsert", row: buildSheetRow(lead as unknown as LeadRow, p.timezone, p.ui_language as Locale) });
    if (!r.ok) throw new Error(`sheets_script_${r.error ?? "error"}`);
  } catch (e) {
    await sql`UPDATE google_sheets SET last_error = ${messageOf(e)} WHERE project_id = ${payload.projectId}`;
    throw e;
  }
  await sql`UPDATE google_sheets SET last_sync_at = now(), last_error = NULL, synced_count = synced_count + 1 WHERE project_id = ${payload.projectId}`;
}

/** Called whenever a lead is created or changed. Cheap when Google Sheets is not connected. */
export async function queueSheetSync(projectId: string, leadId: string) {
  try {
    const [g] = await sql`SELECT 1 FROM google_sheets WHERE project_id = ${projectId} AND url IS NOT NULL`;
    if (!g) return;
    // A pending job for the same lead is enough: it reads the lead's latest state when it runs.
    await enqueue("sheets.sync", { projectId, leadId }, { idempotencyKey: `sheets:${leadId}`, maxAttempts: 6 });
  } catch {
    /* never let the sheet break lead handling */
  }
}

/** Queue every existing (non-test) lead, oldest first, spread out a little so the script is not flooded. */
async function queueAllLeads(projectId: string) {
  const leads = await sql`SELECT l.id FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
    WHERE l.project_id = ${projectId} AND COALESCE(c.is_test, false) = false ORDER BY l.created_at ASC LIMIT 300`;
  let i = 0;
  for (const l of leads) {
    await enqueue("sheets.sync", { projectId, leadId: l.id }, { idempotencyKey: `sheets:${l.id}`, maxAttempts: 6, runAt: new Date(Date.now() + i++ * 600) });
  }
  return leads.length;
}

// ---------- dashboard ----------

export async function sheetsInfo(projectId: string) {
  const g = await loadSheets(projectId);
  const p = await getProject(projectId);
  if (!g || !p) return { enabled: false as const };
  return {
    enabled: true as const,
    connected: !!g.url,
    script: sheetsScript(g.secret, p.ui_language as Locale),
    last_error: g.last_error as string | null,
    last_sync_at: g.last_sync_at as string | null,
    synced_count: g.synced_count as number,
  };
}

/** Step 1: create the shared secret so the owner can copy the matching script. */
export async function startSheets(projectId: string) {
  await sql`INSERT INTO google_sheets (project_id, secret) VALUES (${projectId}, ${encrypt(randomSecret(24))}) ON CONFLICT (project_id) DO NOTHING`;
  return sheetsInfo(projectId);
}

function explain(e: unknown): HttpError {
  const m = messageOf(e);
  if (m === "sheets_script_bad_secret") return new HttpError(400, "sheets_bad_secret");
  if (m === "sheets_not_a_script_reply") return new HttpError(400, "sheets_not_open");
  return new HttpError(502, "sheets_unreachable", m);
}

/** Last step: the owner pasted the web app address. A test call proves the script is deployed and the secret matches. */
export async function connectSheets(projectId: string, rawUrl: string) {
  const url = rawUrl.trim();
  if (!isScriptUrl(url)) throw new HttpError(400, "sheets_bad_url");
  const g = await loadSheets(projectId);
  if (!g) throw new HttpError(400, "sheets_not_started");
  try {
    const r = await callScript(url, { secret: g.secret, action: "ping" });
    if (!r.ok) throw new Error(`sheets_script_${r.error ?? "error"}`);
  } catch (e) {
    throw explain(e);
  }
  await sql`UPDATE google_sheets SET url = ${encrypt(url)}, last_error = NULL WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "integration.google_sheets.connected");
  await queueAllLeads(projectId); // fill the sheet with the leads that already exist
  return sheetsInfo(projectId);
}

export async function checkSheets(projectId: string) {
  const g = await loadSheets(projectId, { connectedOnly: true });
  if (!g) throw new HttpError(404, "not_found");
  try {
    const r = await callScript(g.url!, { secret: g.secret, action: "ping" });
    if (!r.ok) throw new Error(`sheets_script_${r.error ?? "error"}`);
    await sql`UPDATE google_sheets SET last_error = NULL WHERE project_id = ${projectId}`;
    return { ok: true, error: null as string | null };
  } catch (e) {
    const m = messageOf(e);
    await sql`UPDATE google_sheets SET last_error = ${m} WHERE project_id = ${projectId}`;
    return { ok: false, error: m };
  }
}

/** "Send all leads again": rewrites every row (rows are matched by lead ID, so nothing is duplicated). */
export async function resyncSheets(projectId: string) {
  const [g] = await sql`SELECT 1 FROM google_sheets WHERE project_id = ${projectId} AND url IS NOT NULL`;
  if (!g) throw new HttpError(404, "not_found");
  return { queued: await queueAllLeads(projectId) };
}

export async function disconnectSheets(projectId: string) {
  await sql`DELETE FROM google_sheets WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "integration.google_sheets.disconnected");
}
