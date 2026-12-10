import { resilientFetch } from "../resilience";
import { decrypt, encrypt } from "../crypto";
import { sql } from "../db";
import { HttpError } from "../http";
import { dashboardLink } from "../engine/notify";
import type { Locale } from "@/i18n/config";
import { enqueue } from "../queue";
import { audit, getProject } from "../projects";
import { CHANNEL_LABELS, leadDetails } from "./google-sheets";

/**
 * amoCRM: every lead becomes a contact + deal in the owner's amoCRM, and the deal follows the lead's status
 * (new -> first stage, in progress -> second stage, won/lost -> amoCRM's "Closed" stages). The owner creates a private
 * integration in amoCRM and pastes the account address and a long-lived token, so no OAuth app is needed on our side.
 * Test-chat leads are not sent.
 */

const WON = 142; // amoCRM's fixed ids of the system stages "Closed - won" / "Closed - lost"
const LOST = 143;
const HOST_RE = /^[a-z0-9][a-z0-9-]{0,62}\.(amocrm\.ru|amocrm\.com|kommo\.com)$/i;

type AmoFetch = (url: string, init?: RequestInit) => Promise<Response>;
let amoFetch: AmoFetch = (url, init) => fetch(url, init);
/** Tests replace the HTTP client to talk to a fake amoCRM. */
export function setAmoFetch(f: AmoFetch | null) {
  amoFetch = f ?? ((url, init) => fetch(url, init));
}

/** "mybiz.amocrm.ru", "https://mybiz.amocrm.ru/leads/pipeline/1" ... -> "https://mybiz.amocrm.ru", or null when it is not an amoCRM account address. */
export function normalizeAmoUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > 200) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && /^https?:\/\//i.test(v))) return null;
  if (u.username || u.password || u.port || !HOST_RE.test(u.hostname)) return null;
  return `https://${u.hostname.toLowerCase()}`;
}

class AmoError extends Error {}

async function amo<T = unknown>(base: string, token: string, method: string, path: string, body?: unknown): Promise<T | null> {
  let res: Response;
  try {
    res = await resilientFetch(amoFetch, `${base}/api/v4${path}`, {
      method,
      redirect: "manual", // never follow a redirect to somewhere else with the token attached
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, { timeoutMs: 20_000 });
  } catch (e) {
    throw new AmoError(`amo_unreachable: ${(e as Error).message}`);
  }
  if (res.status === 204) return null;
  if (res.status === 401) throw new AmoError("amo_bad_token");
  if (res.status === 403) throw new AmoError("amo_forbidden");
  if (res.status === 402) throw new AmoError("amo_account_expired");
  if (res.status === 429) throw new AmoError("amo_rate_limited");
  if (res.status >= 300 && res.status < 400) throw new AmoError("amo_bad_url");
  const text = (await res.text()).slice(0, 2000);
  if (res.status === 404) throw new AmoError(`amo_not_found`);
  if (!res.ok) throw new AmoError(`amo_http_${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AmoError("amo_bad_url"); // an HTML page: this is not an amoCRM API address
  }
}

// ---------- pipelines ----------

export interface Stage {
  id: number;
  name: string;
}
export interface Pipeline {
  id: number;
  name: string;
  stages: Stage[]; // the stages a lead can be moved to, including the two closed ones
}

interface RawPipeline {
  id: number;
  name: string;
  is_main?: boolean;
  _embedded?: { statuses?: { id: number; name: string; sort: number; type?: number }[] };
}

async function loadPipelines(base: string, token: string): Promise<(Pipeline & { open: Stage[]; main: boolean })[]> {
  const r = await amo<{ _embedded?: { pipelines?: RawPipeline[] } }>(base, token, "GET", "/leads/pipelines");
  return (r?._embedded?.pipelines ?? []).map((p) => {
    const all = [...(p._embedded?.statuses ?? [])].sort((a, b) => a.sort - b.sort);
    // The "incoming leads" stage (type 1) cannot be chosen through the API; 142 / 143 are the closed stages.
    const open = all.filter((s) => s.type !== 1 && s.id !== WON && s.id !== LOST).map((s) => ({ id: s.id, name: s.name }));
    const won = all.find((s) => s.id === WON);
    const lost = all.find((s) => s.id === LOST);
    return { id: p.id, name: p.name, main: !!p.is_main, open, stages: [...open, { id: WON, name: won?.name ?? "Closed - won" }, { id: LOST, name: lost?.name ?? "Closed - lost" }] };
  });
}

type StatusMap = Record<"new" | "in_progress" | "won" | "lost", number | null>;
const defaultMap = (p: { open: Stage[] }): StatusMap => ({ new: p.open[0]?.id ?? null, in_progress: p.open[1]?.id ?? p.open[0]?.id ?? null, won: WON, lost: LOST });

// ---------- sending leads ----------

const NOTE = {
  en: { head: "Lead from SlotFlow", request: "Request", channel: "Channel", details: "Details", dialog: "Dialog" },
  ru: { head: "Заявка из SlotFlow", request: "Запрос", channel: "Канал", details: "Детали", dialog: "Диалог" },
  kk: { head: "SlotFlow өтінімі", request: "Сұраныс", channel: "Арна", details: "Мәліметтер", dialog: "Диалог" },
};

interface LeadRow {
  id: string;
  name: string | null;
  phone: string | null;
  request: string | null;
  status: string;
  fields: Record<string, unknown> | null;
  customer_id: string | null;
  conversation_id: string | null;
  channel: string | null;
  is_test: boolean | null;
}

export function dealName(l: Pick<LeadRow, "name" | "phone" | "request">): string {
  const who = l.name || l.phone || "SlotFlow";
  return (l.request ? `${who} — ${l.request}` : who).replace(/\s+/g, " ").slice(0, 250);
}

function contactFields(l: Pick<LeadRow, "name" | "phone">) {
  const c: Record<string, unknown> = { name: (l.name || l.phone || "SlotFlow").slice(0, 250) };
  if (l.phone) c.custom_fields_values = [{ field_code: "PHONE", values: [{ value: l.phone, enum_code: "WORK" }] }];
  return c;
}

const messageOf = (e: unknown) => (e as Error).message || "amo_error";

/** Worker job: send one lead's current state to amoCRM. Throws on failure so the queue retries. */
export async function syncLeadToAmo(payload: { projectId: string; leadId: string }) {
  const [a] = await sql`SELECT base_url, token_enc, pipeline_id, status_map FROM amocrm WHERE project_id = ${payload.projectId}`;
  if (!a) return;
  const [lead] = await sql`SELECT l.id, l.name, l.phone, l.request, l.status, l.fields, l.customer_id, l.conversation_id, c.channel, c.is_test
    FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id WHERE l.id = ${payload.leadId} AND l.project_id = ${payload.projectId}`;
  if (!lead || lead.is_test) return;
  const l = lead as unknown as LeadRow;
  const p = await getProject(payload.projectId);
  if (!p) return;
  const base = a.base_url as string;
  const token = decrypt(a.token_enc);
  const pipelineId = a.pipeline_id != null ? Number(a.pipeline_id) : null;
  const stageId = (a.status_map as Partial<StatusMap>)[l.status as keyof StatusMap] ?? null;
  const place: Record<string, unknown> = {};
  if (pipelineId) place.pipeline_id = pipelineId;
  if (stageId) place.status_id = Number(stageId);
  const sig = `${l.name ?? ""}|${l.phone ?? ""}`;

  try {
    const [link] = await sql`SELECT amo_lead_id, amo_contact_id, contact_sig FROM amocrm_links WHERE lead_id = ${l.id} AND account = ${base}`;
    let done = false;
    if (link) {
      try {
        await amo(base, token, "PATCH", `/leads/${link.amo_lead_id}`, { name: dealName(l), ...place });
        if (link.amo_contact_id && link.contact_sig !== sig && (l.name || l.phone)) {
          await amo(base, token, "PATCH", `/contacts/${link.amo_contact_id}`, contactFields(l));
          await sql`UPDATE amocrm_links SET contact_sig = ${sig}, updated_at = now() WHERE lead_id = ${l.id}`;
        }
        done = true;
      } catch (e) {
        if (messageOf(e) !== "amo_not_found") throw e; // the deal was deleted in amoCRM: create it again below
        await sql`DELETE FROM amocrm_links WHERE lead_id = ${l.id}`;
      }
    }
    if (!done) await createDeal(base, token, payload.projectId, l, place, sig, p.ui_language as Locale);
  } catch (e) {
    await sql`UPDATE amocrm SET last_error = ${messageOf(e).slice(0, 300)} WHERE project_id = ${payload.projectId}`;
    throw e;
  }
  await sql`UPDATE amocrm SET last_sync_at = now(), last_error = NULL, synced_count = synced_count + 1 WHERE project_id = ${payload.projectId}`;
}

async function createDeal(base: string, token: string, projectId: string, l: LeadRow, place: Record<string, unknown>, sig: string, locale: Locale) {
  // The same customer can leave several leads: they share one contact instead of creating duplicates.
  const [known] = l.customer_id
    ? await sql`SELECT al.amo_contact_id FROM amocrm_links al JOIN leads x ON x.id = al.lead_id
        WHERE x.customer_id = ${l.customer_id} AND al.account = ${base} AND al.amo_contact_id IS NOT NULL LIMIT 1`
    : [];
  let amoLeadId: number;
  let amoContactId: number | null = null;
  if (known) {
    amoContactId = Number(known.amo_contact_id);
    const r = await amo<{ _embedded?: { leads?: { id: number }[] } }>(base, token, "POST", "/leads", [{ name: dealName(l), ...place, _embedded: { contacts: [{ id: amoContactId }] } }]);
    amoLeadId = Number(r?._embedded?.leads?.[0]?.id);
  } else {
    const deal: Record<string, unknown> = { name: dealName(l), ...place };
    if (l.name || l.phone) deal._embedded = { contacts: [contactFields(l)] };
    const r = await amo<{ id: number; contact_id?: number | null }[]>(base, token, "POST", "/leads/complex", [deal]);
    amoLeadId = Number(r?.[0]?.id);
    amoContactId = r?.[0]?.contact_id != null ? Number(r[0].contact_id) : null;
  }
  if (!Number.isFinite(amoLeadId)) throw new AmoError("amo_bad_reply");
  await sql`INSERT INTO amocrm_links (lead_id, project_id, account, amo_lead_id, amo_contact_id, contact_sig)
    VALUES (${l.id}, ${projectId}, ${base}, ${amoLeadId}, ${amoContactId}, ${sig})
    ON CONFLICT (lead_id) DO UPDATE SET account = EXCLUDED.account, amo_lead_id = EXCLUDED.amo_lead_id, amo_contact_id = EXCLUDED.amo_contact_id, contact_sig = EXCLUDED.contact_sig, updated_at = now()`;
  // A note with what the customer wrote, so the manager sees the context inside the deal. A failed note must not repeat the whole deal.
  try {
    const t = NOTE[locale] ?? NOTE.en;
    const text = [t.head, l.request && `${t.request}: ${l.request}`, l.channel && `${t.channel}: ${CHANNEL_LABELS[l.channel] ?? l.channel}`, leadDetails(l.fields) && `${t.details}: ${leadDetails(l.fields)}`, `${t.dialog}: ${dashboardLink(locale, l.conversation_id ?? undefined)}`].filter(Boolean).join("\n");
    await amo(base, token, "POST", `/leads/${amoLeadId}/notes`, [{ note_type: "common", params: { text } }]);
  } catch {
    /* ignore */
  }
}

/** Called whenever a lead is created or changed. Cheap when amoCRM is not connected. */
export async function queueAmoSync(projectId: string, leadId: string) {
  try {
    const [a] = await sql`SELECT 1 FROM amocrm WHERE project_id = ${projectId}`;
    if (!a) return;
    await enqueue("amo.sync", { projectId, leadId }, { idempotencyKey: `amo:${leadId}`, maxAttempts: 6 });
  } catch {
    /* never let the CRM break lead handling */
  }
}

/** Queue every existing (non-test) lead, oldest first. amoCRM allows about 7 requests a second, so they are spread out. */
async function queueAllLeads(projectId: string) {
  const leads = await sql`SELECT l.id FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
    WHERE l.project_id = ${projectId} AND COALESCE(c.is_test, false) = false ORDER BY l.created_at ASC LIMIT 300`;
  let i = 0;
  for (const l of leads) {
    await enqueue("amo.sync", { projectId, leadId: l.id }, { idempotencyKey: `amo:${l.id}`, maxAttempts: 6, runAt: new Date(Date.now() + i++ * 700) });
  }
  return leads.length;
}

// ---------- dashboard ----------

export async function amoInfo(projectId: string) {
  const [a] = await sql`SELECT base_url, token_enc, account_name, pipeline_id, status_map, last_error, last_sync_at, synced_count FROM amocrm WHERE project_id = ${projectId}`;
  if (!a) return { enabled: false as const };
  let pipelines: Pipeline[] = [];
  try {
    pipelines = (await loadPipelines(a.base_url, decrypt(a.token_enc))).map((p) => ({ id: p.id, name: p.name, stages: p.stages }));
  } catch {
    /* the dashboard still opens; the problem shows through "Check connection" */
  }
  return {
    enabled: true as const,
    base_url: a.base_url as string,
    account_name: a.account_name as string | null,
    pipeline_id: a.pipeline_id != null ? Number(a.pipeline_id) : null,
    status_map: a.status_map as Partial<StatusMap>,
    pipelines,
    last_error: a.last_error as string | null,
    last_sync_at: a.last_sync_at as string | null,
    synced_count: a.synced_count as number,
  };
}

function explain(e: unknown): HttpError {
  const m = messageOf(e);
  for (const code of ["amo_bad_token", "amo_forbidden", "amo_account_expired", "amo_bad_url", "amo_rate_limited"]) if (m === code) return new HttpError(400, code);
  return new HttpError(502, "amo_unreachable", m);
}

export async function connectAmo(projectId: string, rawUrl: string, rawToken: string) {
  const base = normalizeAmoUrl(rawUrl);
  if (!base) throw new HttpError(400, "amo_bad_url");
  const token = rawToken.trim();
  if (token.length < 20) throw new HttpError(400, "amo_bad_token");
  let account: { name?: string } | null;
  let pipelines: Awaited<ReturnType<typeof loadPipelines>>;
  try {
    account = await amo<{ name?: string }>(base, token, "GET", "/account");
    pipelines = await loadPipelines(base, token);
  } catch (e) {
    throw explain(e);
  }
  const main = pipelines.find((p) => p.main) ?? pipelines[0];
  await sql`INSERT INTO amocrm (project_id, base_url, token_enc, account_name, pipeline_id, status_map)
    VALUES (${projectId}, ${base}, ${encrypt(token)}, ${account?.name ?? null}, ${main?.id ?? null}, ${sql.json((main ? defaultMap(main) : {}) as never)}::jsonb)
    ON CONFLICT (project_id) DO UPDATE SET base_url = EXCLUDED.base_url, token_enc = EXCLUDED.token_enc, account_name = EXCLUDED.account_name,
      pipeline_id = EXCLUDED.pipeline_id, status_map = EXCLUDED.status_map, last_error = NULL`;
  await audit(projectId, "owner", "integration.amocrm.connected");
  await queueAllLeads(projectId); // existing leads become deals
  return amoInfo(projectId);
}

/** Choose the pipeline and which stage each SlotFlow status moves the deal to. */
export async function saveAmoSettings(projectId: string, input: { pipeline_id: number; status_map: Partial<StatusMap> }) {
  const [a] = await sql`SELECT base_url, token_enc FROM amocrm WHERE project_id = ${projectId}`;
  if (!a) throw new HttpError(404, "not_found");
  let pipelines: Awaited<ReturnType<typeof loadPipelines>>;
  try {
    pipelines = await loadPipelines(a.base_url, decrypt(a.token_enc));
  } catch (e) {
    throw explain(e);
  }
  const pipe = pipelines.find((p) => p.id === input.pipeline_id);
  if (!pipe) throw new HttpError(400, "amo_bad_pipeline");
  const map: StatusMap = { new: null, in_progress: null, won: null, lost: null };
  for (const k of Object.keys(map) as (keyof StatusMap)[]) {
    const v = input.status_map[k];
    if (v == null) continue;
    if (!pipe.stages.some((s) => s.id === v)) throw new HttpError(400, "amo_bad_pipeline");
    map[k] = v;
  }
  await sql`UPDATE amocrm SET pipeline_id = ${pipe.id}, status_map = ${sql.json(map as never)}::jsonb WHERE project_id = ${projectId}`;
  return amoInfo(projectId);
}

export async function checkAmo(projectId: string) {
  const [a] = await sql`SELECT base_url, token_enc FROM amocrm WHERE project_id = ${projectId}`;
  if (!a) throw new HttpError(404, "not_found");
  try {
    await amo(a.base_url, decrypt(a.token_enc), "GET", "/account");
    await sql`UPDATE amocrm SET last_error = NULL WHERE project_id = ${projectId}`;
    return { ok: true, error: null as string | null };
  } catch (e) {
    const m = messageOf(e);
    await sql`UPDATE amocrm SET last_error = ${m.slice(0, 300)} WHERE project_id = ${projectId}`;
    return { ok: false, error: m };
  }
}

/** "Send all leads again": updates the deals that exist and creates the missing ones. */
export async function resyncAmo(projectId: string) {
  const [a] = await sql`SELECT 1 FROM amocrm WHERE project_id = ${projectId}`;
  if (!a) throw new HttpError(404, "not_found");
  return { queued: await queueAllLeads(projectId) };
}

export async function disconnectAmo(projectId: string) {
  await sql`DELETE FROM amocrm WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "integration.amocrm.disconnected");
}
