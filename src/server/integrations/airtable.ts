import { resilientFetch } from "../resilience";
import { decrypt, encrypt } from "../crypto";
import { sql } from "../db";
import { HttpError } from "../http";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { enqueue } from "../queue";
import { audit, getProject } from "../projects";
import { CHANNEL_LABELS, leadDetails } from "./google-sheets";

/**
 * Airtable: every lead becomes a record in the owner's table and follows the lead when it changes. The owner creates a
 * personal access token (scopes data.records:read and data.records:write for that base) and a table with the text
 * fields Name, Phone, Request, Status, Channel and Details. Test-chat leads are not sent.
 */

const API = "https://api.airtable.com/v0";
const BASE_RE = /^app[A-Za-z0-9]{14}$/;

type AtFetch = (url: string, init?: RequestInit) => Promise<Response>;
let atFetch: AtFetch = (url, init) => fetch(url, init);
/** Tests replace the HTTP client to talk to a fake Airtable. */
export function setAirtableFetch(f: AtFetch | null) {
  atFetch = f ?? ((url, init) => fetch(url, init));
}

class AtError extends Error {}
const messageOf = (e: unknown) => (e as Error).message || "airtable_error";

/** One call. Airtable answers with an HTTP status; the error type (for example UNKNOWN_FIELD_NAME) is in the body. */
async function at<T = unknown>(token: string, baseId: string, table: string, method: string, path = "", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await resilientFetch(atFetch, `${API}/${baseId}/${encodeURIComponent(table)}${path}`, {
      method,
      redirect: "manual",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, { timeoutMs: 20_000, idempotent: method !== "POST" || path !== "" });
  } catch (e) {
    throw new AtError(`airtable_unreachable: ${(e as Error).message}`);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: { type?: string; message?: string } | string };
  if (res.ok) return data;
  const type = typeof data.error === "string" ? data.error : (data.error?.type ?? "");
  const code: Record<number, string> = { 401: "airtable_bad_token", 403: "airtable_forbidden", 404: "airtable_not_found", 429: "airtable_rate_limited" };
  if (res.status === 422 && /UNKNOWN_FIELD_NAME/.test(type)) throw new AtError("airtable_missing_field");
  throw new AtError(code[res.status] ?? `airtable_error: ${res.status} ${type}`.trim().slice(0, 300));
}

// ---------- sending leads ----------

interface LeadRow {
  id: string;
  name: string | null;
  phone: string | null;
  request: string | null;
  status: string;
  fields: Record<string, unknown> | null;
  channel: string | null;
}

/** The record's fields, in the owner's language for the status. */
export function recordFields(l: LeadRow, locale: Locale): Record<string, string> {
  const statuses = getDict(locale).dash.leads.statuses as Record<string, string>;
  return {
    Name: l.name ?? "",
    Phone: l.phone ?? "",
    Request: l.request ?? "",
    Status: statuses[l.status] ?? l.status,
    Channel: CHANNEL_LABELS[l.channel ?? ""] ?? l.channel ?? "",
    Details: leadDetails(l.fields),
  };
}

/** Worker job: send one lead's current state to Airtable. Throws on failure so the queue retries. */
export async function syncLeadToAirtable(payload: { projectId: string; leadId: string }) {
  const [a] = await sql`SELECT token_enc, base_id, table_name FROM airtable WHERE project_id = ${payload.projectId}`;
  if (!a) return;
  const [lead] = await sql`SELECT l.id, l.name, l.phone, l.request, l.status, l.fields, c.channel, c.is_test
    FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id WHERE l.id = ${payload.leadId} AND l.project_id = ${payload.projectId}`;
  if (!lead || lead.is_test) return;
  const p = await getProject(payload.projectId);
  if (!p) return;
  const token = decrypt(a.token_enc);
  const fields = recordFields(lead as unknown as LeadRow, p.ui_language as Locale);
  try {
    const [link] = await sql`SELECT record_id FROM airtable_links WHERE lead_id = ${lead.id} AND base_id = ${a.base_id}`;
    let done = false;
    if (link) {
      try {
        await at(token, a.base_id, a.table_name, "PATCH", `/${link.record_id}`, { fields, typecast: true });
        done = true;
      } catch (e) {
        if (messageOf(e) !== "airtable_not_found") throw e; // the record was deleted in Airtable: create it again
        await sql`DELETE FROM airtable_links WHERE lead_id = ${lead.id}`;
      }
    }
    if (!done) {
      const r = await at<{ records?: { id: string }[] }>(token, a.base_id, a.table_name, "POST", "", { records: [{ fields }], typecast: true });
      const id = r.records?.[0]?.id;
      if (!id) throw new AtError("airtable_bad_reply");
      await sql`INSERT INTO airtable_links (lead_id, project_id, base_id, record_id) VALUES (${lead.id}, ${payload.projectId}, ${a.base_id}, ${id})
        ON CONFLICT (lead_id) DO UPDATE SET base_id = EXCLUDED.base_id, record_id = EXCLUDED.record_id, updated_at = now()`;
    }
  } catch (e) {
    await sql`UPDATE airtable SET last_error = ${messageOf(e).slice(0, 300)} WHERE project_id = ${payload.projectId}`;
    throw e;
  }
  await sql`UPDATE airtable SET last_sync_at = now(), last_error = NULL, synced_count = synced_count + 1 WHERE project_id = ${payload.projectId}`;
}

/** Called whenever a lead is created or changed. Cheap when Airtable is not connected. */
export async function queueAirtableSync(projectId: string, leadId: string) {
  try {
    const [a] = await sql`SELECT 1 FROM airtable WHERE project_id = ${projectId}`;
    if (!a) return;
    await enqueue("airtable.sync", { projectId, leadId }, { idempotencyKey: `airtable:${leadId}`, maxAttempts: 6 });
  } catch {
    /* never let Airtable break lead handling */
  }
}

/** Queue every existing (non-test) lead. Airtable allows about 5 requests a second per base, so they are spread out. */
async function queueAllLeads(projectId: string) {
  const leads = await sql`SELECT l.id FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
    WHERE l.project_id = ${projectId} AND COALESCE(c.is_test, false) = false ORDER BY l.created_at ASC LIMIT 300`;
  let i = 0;
  for (const l of leads) {
    await enqueue("airtable.sync", { projectId, leadId: l.id }, { idempotencyKey: `airtable:${l.id}`, maxAttempts: 6, runAt: new Date(Date.now() + i++ * 400) });
  }
  return leads.length;
}

// ---------- dashboard ----------

export async function airtableInfo(projectId: string) {
  const [a] = await sql`SELECT base_id, table_name, last_error, last_sync_at, synced_count FROM airtable WHERE project_id = ${projectId}`;
  if (!a) return { enabled: false as const };
  return { enabled: true as const, base_id: a.base_id as string, table_name: a.table_name as string, last_error: a.last_error as string | null, last_sync_at: a.last_sync_at as string | null, synced_count: a.synced_count as number };
}

function explain(e: unknown): HttpError {
  const m = messageOf(e);
  for (const code of ["airtable_bad_token", "airtable_forbidden", "airtable_not_found", "airtable_rate_limited"]) if (m === code) return new HttpError(400, code);
  return new HttpError(502, "airtable_unreachable", m);
}

/** The connection is checked by reading one record from the table: it proves the token, the base and the table. */
export async function connectAirtable(projectId: string, input: { baseId: string; table: string; token: string }) {
  if (!BASE_RE.test(input.baseId)) throw new HttpError(400, "airtable_bad_base");
  try {
    await at(input.token, input.baseId, input.table, "GET", "?maxRecords=1");
  } catch (e) {
    throw explain(e);
  }
  await sql`INSERT INTO airtable (project_id, token_enc, base_id, table_name) VALUES (${projectId}, ${encrypt(input.token)}, ${input.baseId}, ${input.table})
    ON CONFLICT (project_id) DO UPDATE SET token_enc = EXCLUDED.token_enc, base_id = EXCLUDED.base_id, table_name = EXCLUDED.table_name, last_error = NULL`;
  await audit(projectId, "owner", "integration.airtable.connected");
  await queueAllLeads(projectId);
  return airtableInfo(projectId);
}

export async function checkAirtable(projectId: string) {
  const [a] = await sql`SELECT token_enc, base_id, table_name FROM airtable WHERE project_id = ${projectId}`;
  if (!a) throw new HttpError(404, "not_found");
  try {
    await at(decrypt(a.token_enc), a.base_id, a.table_name, "GET", "?maxRecords=1");
    await sql`UPDATE airtable SET last_error = NULL WHERE project_id = ${projectId}`;
    return { ok: true, error: null as string | null };
  } catch (e) {
    const m = messageOf(e);
    await sql`UPDATE airtable SET last_error = ${m.slice(0, 300)} WHERE project_id = ${projectId}`;
    return { ok: false, error: m };
  }
}

/** "Send all leads again": updates the records that exist and creates the missing ones. */
export async function resyncAirtable(projectId: string) {
  const [a] = await sql`SELECT 1 FROM airtable WHERE project_id = ${projectId}`;
  if (!a) throw new HttpError(404, "not_found");
  return { queued: await queueAllLeads(projectId) };
}

export async function disconnectAirtable(projectId: string) {
  await sql`DELETE FROM airtable WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "integration.airtable.disconnected");
}
