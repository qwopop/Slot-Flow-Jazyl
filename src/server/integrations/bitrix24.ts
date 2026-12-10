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
 * Bitrix24 (cloud) through an "inbound webhook": the owner creates one in Bitrix24 (Developer resources -> Other ->
 * Inbound webhook, with access to CRM) and pastes its address. Classic CRM: every lead becomes a CRM lead.
 * Simple CRM (leads switched off): every lead becomes a contact + deal. The record follows the lead's status.
 * Test-chat leads are not sent.
 */

type Entity = "lead" | "deal";
type StatusKey = "new" | "in_progress" | "won" | "lost";
type StatusMap = Record<StatusKey, string | null>;

// https://<account>.bitrix24.<ru|com|eu|de|kz|by|ua|...>/rest/<user id>/<code>/
const HOST_RE = /^[a-z0-9][a-z0-9-]{0,62}\.bitrix24\.(?:com\.br|com\.tr|co\.[a-z]{2}|[a-z]{2,3})$/i;
// Bitrix24 also shows an example call ("/rest/1/<code>/profile/"): anything after the code is ignored
const PATH_RE = /^\/rest\/(\d{1,10})\/([A-Za-z0-9]{8,64})(?:\/[A-Za-z0-9._-]*)*\/?$/;

type BxFetch = (url: string, init?: RequestInit) => Promise<Response>;
let bxFetch: BxFetch = (url, init) => fetch(url, init);
/** Tests replace the HTTP client to talk to a fake Bitrix24. */
export function setBitrixFetch(f: BxFetch | null) {
  bxFetch = f ?? ((url, init) => fetch(url, init));
}

/** The webhook address as the owner copies it from Bitrix24 -> "https://host/rest/1/code/" (always with a trailing slash), or null. */
export function normalizeBitrixWebhook(raw: string): { url: string; host: string } | null {
  const v = raw.trim();
  if (!v || v.length > 300) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash || !HOST_RE.test(u.hostname) || !PATH_RE.test(u.pathname)) return null;
  const m = u.pathname.match(PATH_RE)!;
  return { url: `https://${u.hostname.toLowerCase()}/rest/${m[1]}/${m[2]}/`, host: u.hostname.toLowerCase() };
}

class BxError extends Error {}
const messageOf = (e: unknown) => (e as Error).message || "bitrix_error";

async function bx<T = unknown>(webhook: string, method: string, params: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await resilientFetch(bxFetch, `${webhook}${method}.json`, {
      method: "POST",
      redirect: "manual", // never follow a redirect to somewhere else
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(params),
    }, { timeoutMs: 20_000 });
  } catch (e) {
    throw new BxError(`bitrix_unreachable: ${(e as Error).message}`);
  }
  if (res.status >= 300 && res.status < 400) throw new BxError("bitrix_bad_url");
  const text = await res.text();
  let data: { result?: T; error?: string; error_description?: string };
  try {
    data = JSON.parse(text);
  } catch {
    if (res.status === 429 || res.status === 503) throw new BxError("bitrix_rate_limited");
    throw new BxError("bitrix_bad_url"); // an HTML page: not a Bitrix24 REST address
  }
  const code = String(data.error ?? "");
  const desc = String(data.error_description ?? "");
  if (res.status === 401 || /^(INVALID_CREDENTIALS|NO_AUTH_FOUND|WRONG_AUTH_TYPE|INVALID_TOKEN|expired_token)$/i.test(code)) throw new BxError("bitrix_bad_webhook");
  if (res.status === 403 || /^INSUFFICIENT_SCOPE$/i.test(code)) throw new BxError("bitrix_forbidden");
  if (res.status === 429 || res.status === 503 || /^(QUERY_LIMIT_EXCEEDED|OVERLOAD_LIMIT)$/i.test(code)) throw new BxError("bitrix_rate_limited");
  if (/^NOT_FOUND$/i.test(code) || /not found/i.test(desc)) throw new BxError("bitrix_not_found");
  if (data.error !== undefined || !res.ok) throw new BxError(`bitrix_error: ${code} ${desc}`.trim().slice(0, 300));
  return data.result as T;
}

// ---------- pipelines ----------

export interface Stage {
  id: string;
  name: string;
}
export interface Pipeline {
  id: string;
  name: string;
  stages: Stage[];
}
type Semantic = "process" | "success" | "failure";
interface RawStatus {
  STATUS_ID: string;
  NAME: string;
  SORT?: string | number;
  SEMANTICS?: string | null;
}
interface PipelineFull extends Pipeline {
  semantics: Record<string, Semantic>;
}

const semanticOf = (s: RawStatus): Semantic => {
  if (s.SEMANTICS === "S") return "success";
  if (s.SEMANTICS === "F") return "failure";
  if (/(^|:)(CONVERTED|WON)$/.test(s.STATUS_ID)) return "success";
  if (/(^|:)(JUNK|LOSE|APOLOGY)$/.test(s.STATUS_ID)) return "failure";
  return "process";
};

async function stagesOf(webhook: string, entityId: string): Promise<{ stages: Stage[]; semantics: Record<string, Semantic> }> {
  const rows = (await bx<RawStatus[]>(webhook, "crm.status.list", { filter: { ENTITY_ID: entityId }, order: { SORT: "ASC" } })) ?? [];
  const sorted = [...rows].sort((a, b) => Number(a.SORT ?? 0) - Number(b.SORT ?? 0));
  return { stages: sorted.map((s) => ({ id: s.STATUS_ID, name: s.NAME })), semantics: Object.fromEntries(sorted.map((s) => [s.STATUS_ID, semanticOf(s)])) };
}

async function loadPipelines(webhook: string, entity: Entity): Promise<PipelineFull[]> {
  if (entity === "lead") {
    const s = await stagesOf(webhook, "STATUS");
    return [{ id: "", name: "Leads", ...s }];
  }
  const cats = (await bx<{ ID: string | number; NAME: string }[]>(webhook, "crm.dealcategory.list", {})) ?? [];
  const list = [{ id: "0", name: "General" }, ...cats.map((c) => ({ id: String(c.ID), name: c.NAME }))];
  const out: PipelineFull[] = [];
  for (const c of list) out.push({ ...c, ...(await stagesOf(webhook, c.id === "0" ? "DEAL_STAGE" : `DEAL_STAGE_${c.id}`)) });
  return out;
}

const pick = (p: PipelineFull, sem: Semantic) => p.stages.filter((s) => p.semantics[s.id] === sem);
function defaultMap(p: PipelineFull): StatusMap {
  const open = pick(p, "process");
  return { new: open[0]?.id ?? null, in_progress: open.find((s) => /IN_?PROCESS|PROGRESS|PREPARATION/i.test(s.id))?.id ?? open[1]?.id ?? open[0]?.id ?? null, won: pick(p, "success")[0]?.id ?? null, lost: pick(p, "failure")[0]?.id ?? null };
}

// ---------- sending leads ----------

const NOTE = {
  en: { head: "Lead from SlotFlow", request: "Request", channel: "Channel", details: "Details", dialog: "Dialog" },
  ru: { head: "Заявка из SlotFlow", request: "Запрос", channel: "Канал", details: "Детали", dialog: "Диалог" },
  kk: { head: "SlotFlow өтінімі", request: "Сұраныс", channel: "Арна", details: "Мәліметтер", dialog: "Диалог" },
};
const html = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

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

export function recordTitle(l: Pick<LeadRow, "name" | "phone" | "request">): string {
  const who = l.name || l.phone || "SlotFlow";
  return (l.request ? `${who} — ${l.request}` : who).replace(/\s+/g, " ").slice(0, 250);
}

const phoneField = (phone: string) => [{ VALUE: phone, VALUE_TYPE: "WORK" }];

/** Changing a phone must replace the stored number, not add a second one: reuse the id of the existing value. */
async function phoneUpdate(webhook: string, kind: "lead" | "contact", id: number, phone: string) {
  const got = await bx<{ PHONE?: { ID: string; VALUE: string }[] }>(webhook, `crm.${kind}.get`, { id });
  const existing = got?.PHONE?.[0];
  return existing ? [{ ID: existing.ID, VALUE: phone }] : phoneField(phone);
}

function commentFor(l: LeadRow, locale: Locale): string {
  const t = NOTE[locale] ?? NOTE.en;
  return html(
    [t.head, l.request && `${t.request}: ${l.request}`, l.channel && `${t.channel}: ${CHANNEL_LABELS[l.channel] ?? l.channel}`, leadDetails(l.fields) && `${t.details}: ${leadDetails(l.fields)}`, `${t.dialog}: ${dashboardLink(locale, l.conversation_id ?? undefined)}`]
      .filter(Boolean)
      .join("\n"),
  );
}

/** Worker job: send one lead's current state to Bitrix24. Throws on failure so the queue retries. */
export async function syncLeadToBitrix(payload: { projectId: string; leadId: string }) {
  const [b] = await sql`SELECT webhook_enc, host, entity, pipeline_id, status_map FROM bitrix24 WHERE project_id = ${payload.projectId}`;
  if (!b) return;
  const [lead] = await sql`SELECT l.id, l.name, l.phone, l.request, l.status, l.fields, l.customer_id, l.conversation_id, c.channel, c.is_test
    FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id WHERE l.id = ${payload.leadId} AND l.project_id = ${payload.projectId}`;
  if (!lead || lead.is_test) return;
  const l = lead as unknown as LeadRow;
  const p = await getProject(payload.projectId);
  if (!p) return;
  const hook = decrypt(b.webhook_enc);
  const entity = b.entity as Entity;
  const stage = (b.status_map as Partial<StatusMap>)[l.status as StatusKey] ?? null;
  const sig = `${l.name ?? ""}|${l.phone ?? ""}`;

  try {
    const [link] = await sql`SELECT remote_id, contact_id, contact_sig FROM bitrix24_links WHERE lead_id = ${l.id} AND account = ${b.host} AND entity = ${entity}`;
    let done = false;
    if (link) {
      try {
        const changed = link.contact_sig !== sig && !!(l.name || l.phone);
        if (entity === "lead") {
          const fields: Record<string, unknown> = { TITLE: recordTitle(l) };
          if (stage) fields.STATUS_ID = stage;
          if (changed) {
            if (l.name) fields.NAME = l.name;
            if (l.phone) fields.PHONE = await phoneUpdate(hook, "lead", Number(link.remote_id), l.phone);
          }
          await bx(hook, "crm.lead.update", { id: Number(link.remote_id), fields });
        } else {
          const fields: Record<string, unknown> = { TITLE: recordTitle(l) };
          if (stage) fields.STAGE_ID = stage;
          if (b.pipeline_id != null && b.pipeline_id !== "") fields.CATEGORY_ID = Number(b.pipeline_id);
          await bx(hook, "crm.deal.update", { id: Number(link.remote_id), fields });
          if (changed && link.contact_id) {
            const cf: Record<string, unknown> = {};
            if (l.name) cf.NAME = l.name;
            if (l.phone) cf.PHONE = await phoneUpdate(hook, "contact", Number(link.contact_id), l.phone);
            await bx(hook, "crm.contact.update", { id: Number(link.contact_id), fields: cf });
          }
        }
        if (changed) await sql`UPDATE bitrix24_links SET contact_sig = ${sig}, updated_at = now() WHERE lead_id = ${l.id}`;
        done = true;
      } catch (e) {
        if (messageOf(e) !== "bitrix_not_found") throw e; // deleted in Bitrix24: create it again below
        await sql`DELETE FROM bitrix24_links WHERE lead_id = ${l.id}`;
      }
    }
    if (!done) await createRecord(hook, b.host, entity, b.pipeline_id, stage, payload.projectId, l, sig, p.ui_language as Locale);
  } catch (e) {
    await sql`UPDATE bitrix24 SET last_error = ${messageOf(e).slice(0, 300)} WHERE project_id = ${payload.projectId}`;
    throw e;
  }
  await sql`UPDATE bitrix24 SET last_sync_at = now(), last_error = NULL, synced_count = synced_count + 1 WHERE project_id = ${payload.projectId}`;
}

async function createRecord(hook: string, host: string, entity: Entity, pipelineId: string | null, stage: string | null, projectId: string, l: LeadRow, sig: string, locale: Locale) {
  const comments = commentFor(l, locale);
  let remoteId: number;
  let contactId: number | null = null;
  if (entity === "lead") {
    const fields: Record<string, unknown> = { TITLE: recordTitle(l), COMMENTS: comments, SOURCE_DESCRIPTION: "SlotFlow" };
    if (l.name) fields.NAME = l.name;
    if (l.phone) fields.PHONE = phoneField(l.phone);
    if (stage) fields.STATUS_ID = stage;
    remoteId = Number(await bx<number>(hook, "crm.lead.add", { fields, params: { REGISTER_SONET_EVENT: "N" } }));
  } else {
    // One contact per customer, shared by all of their deals.
    const [known] = l.customer_id
      ? await sql`SELECT bl.contact_id FROM bitrix24_links bl JOIN leads x ON x.id = bl.lead_id
          WHERE x.customer_id = ${l.customer_id} AND bl.account = ${host} AND bl.entity = 'deal' AND bl.contact_id IS NOT NULL LIMIT 1`
      : [];
    if (known) contactId = Number(known.contact_id);
    else if (l.name || l.phone) {
      const cf: Record<string, unknown> = { NAME: l.name || l.phone };
      if (l.phone) cf.PHONE = phoneField(l.phone);
      contactId = Number(await bx<number>(hook, "crm.contact.add", { fields: cf, params: { REGISTER_SONET_EVENT: "N" } }));
    }
    const fields: Record<string, unknown> = { TITLE: recordTitle(l), COMMENTS: comments, SOURCE_DESCRIPTION: "SlotFlow" };
    if (contactId) fields.CONTACT_ID = contactId;
    if (stage) fields.STAGE_ID = stage;
    if (pipelineId != null && pipelineId !== "") fields.CATEGORY_ID = Number(pipelineId);
    remoteId = Number(await bx<number>(hook, "crm.deal.add", { fields, params: { REGISTER_SONET_EVENT: "N" } }));
  }
  if (!Number.isFinite(remoteId)) throw new BxError("bitrix_bad_reply");
  await sql`INSERT INTO bitrix24_links (lead_id, project_id, account, entity, remote_id, contact_id, contact_sig)
    VALUES (${l.id}, ${projectId}, ${host}, ${entity}, ${remoteId}, ${contactId}, ${sig})
    ON CONFLICT (lead_id) DO UPDATE SET account = EXCLUDED.account, entity = EXCLUDED.entity, remote_id = EXCLUDED.remote_id,
      contact_id = EXCLUDED.contact_id, contact_sig = EXCLUDED.contact_sig, updated_at = now()`;
}

/** Called whenever a lead is created or changed. Cheap when Bitrix24 is not connected. */
export async function queueBitrixSync(projectId: string, leadId: string) {
  try {
    const [b] = await sql`SELECT 1 FROM bitrix24 WHERE project_id = ${projectId}`;
    if (!b) return;
    await enqueue("bitrix.sync", { projectId, leadId }, { idempotencyKey: `bitrix:${leadId}`, maxAttempts: 6 });
  } catch {
    /* never let the CRM break lead handling */
  }
}

/** Queue every existing (non-test) lead. Bitrix24 allows about 2 requests a second for webhooks, so they are spread out. */
async function queueAllLeads(projectId: string) {
  const leads = await sql`SELECT l.id FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
    WHERE l.project_id = ${projectId} AND COALESCE(c.is_test, false) = false ORDER BY l.created_at ASC LIMIT 300`;
  let i = 0;
  for (const l of leads) {
    await enqueue("bitrix.sync", { projectId, leadId: l.id }, { idempotencyKey: `bitrix:${l.id}`, maxAttempts: 6, runAt: new Date(Date.now() + i++ * 1800) });
  }
  return leads.length;
}

// ---------- dashboard ----------

export async function bitrixInfo(projectId: string) {
  const [b] = await sql`SELECT webhook_enc, host, entity, pipeline_id, status_map, last_error, last_sync_at, synced_count FROM bitrix24 WHERE project_id = ${projectId}`;
  if (!b) return { enabled: false as const };
  let pipelines: Pipeline[] = [];
  try {
    pipelines = (await loadPipelines(decrypt(b.webhook_enc), b.entity)).map((p) => ({ id: p.id, name: p.name, stages: p.stages }));
  } catch {
    /* the dashboard still opens; the problem shows through "Check connection" */
  }
  return {
    enabled: true as const,
    host: b.host as string,
    entity: b.entity as Entity,
    pipeline_id: (b.pipeline_id as string | null) ?? "",
    status_map: b.status_map as Partial<StatusMap>,
    pipelines,
    last_error: b.last_error as string | null,
    last_sync_at: b.last_sync_at as string | null,
    synced_count: b.synced_count as number,
  };
}

function explain(e: unknown): HttpError {
  const m = messageOf(e);
  for (const code of ["bitrix_bad_webhook", "bitrix_forbidden", "bitrix_bad_url", "bitrix_rate_limited"]) if (m === code) return new HttpError(400, code);
  return new HttpError(502, "bitrix_unreachable", m);
}

export async function connectBitrix(projectId: string, rawWebhook: string, entity: Entity) {
  const hook = normalizeBitrixWebhook(rawWebhook);
  if (!hook) throw new HttpError(400, "bitrix_bad_url");
  let pipelines: PipelineFull[];
  try {
    await bx(hook.url, "profile"); // proves the address and code are valid
    pipelines = await loadPipelines(hook.url, entity); // proves the CRM permission
  } catch (e) {
    throw explain(e);
  }
  const first = pipelines[0];
  await sql`INSERT INTO bitrix24 (project_id, webhook_enc, host, entity, pipeline_id, status_map)
    VALUES (${projectId}, ${encrypt(hook.url)}, ${hook.host}, ${entity}, ${first?.id ?? null}, ${sql.json((first ? defaultMap(first) : {}) as never)}::jsonb)
    ON CONFLICT (project_id) DO UPDATE SET webhook_enc = EXCLUDED.webhook_enc, host = EXCLUDED.host, entity = EXCLUDED.entity,
      pipeline_id = EXCLUDED.pipeline_id, status_map = EXCLUDED.status_map, last_error = NULL`;
  await audit(projectId, "owner", "integration.bitrix24.connected");
  await queueAllLeads(projectId);
  return bitrixInfo(projectId);
}

/** Choose classic leads or deals, the deal pipeline and which stage each SlotFlow status moves the record to. */
export async function saveBitrixSettings(projectId: string, input: { entity: Entity; pipeline_id: string; status_map: Partial<StatusMap> }) {
  const [b] = await sql`SELECT webhook_enc FROM bitrix24 WHERE project_id = ${projectId}`;
  if (!b) throw new HttpError(404, "not_found");
  let pipelines: PipelineFull[];
  try {
    pipelines = await loadPipelines(decrypt(b.webhook_enc), input.entity);
  } catch (e) {
    throw explain(e);
  }
  const pipe = pipelines.find((p) => p.id === input.pipeline_id);
  if (!pipe) throw new HttpError(400, "bitrix_bad_pipeline");
  const map: StatusMap = { new: null, in_progress: null, won: null, lost: null };
  for (const k of Object.keys(map) as StatusKey[]) {
    const v = input.status_map[k];
    if (v == null || v === "") continue;
    if (!pipe.stages.some((s) => s.id === v)) throw new HttpError(400, "bitrix_bad_pipeline");
    map[k] = v;
  }
  // Nothing chosen (for example right after switching between leads and deals): use the sensible defaults of that pipeline.
  const final = Object.values(map).every((v) => v == null) ? defaultMap(pipe) : map;
  await sql`UPDATE bitrix24 SET entity = ${input.entity}, pipeline_id = ${pipe.id}, status_map = ${sql.json(final as never)}::jsonb WHERE project_id = ${projectId}`;
  return bitrixInfo(projectId);
}

export async function checkBitrix(projectId: string) {
  const [b] = await sql`SELECT webhook_enc, entity FROM bitrix24 WHERE project_id = ${projectId}`;
  if (!b) throw new HttpError(404, "not_found");
  try {
    const hook = decrypt(b.webhook_enc);
    await bx(hook, "profile");
    await stagesOf(hook, b.entity === "deal" ? "DEAL_STAGE" : "STATUS"); // CRM permission still present
    await sql`UPDATE bitrix24 SET last_error = NULL WHERE project_id = ${projectId}`;
    return { ok: true, error: null as string | null };
  } catch (e) {
    const m = messageOf(e);
    await sql`UPDATE bitrix24 SET last_error = ${m.slice(0, 300)} WHERE project_id = ${projectId}`;
    return { ok: false, error: m };
  }
}

/** "Send all leads again": updates the records that exist and creates the missing ones. */
export async function resyncBitrix(projectId: string) {
  const [b] = await sql`SELECT 1 FROM bitrix24 WHERE project_id = ${projectId}`;
  if (!b) throw new HttpError(404, "not_found");
  return { queued: await queueAllLeads(projectId) };
}

export async function disconnectBitrix(projectId: string) {
  await sql`DELETE FROM bitrix24 WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "integration.bitrix24.disconnected");
}
