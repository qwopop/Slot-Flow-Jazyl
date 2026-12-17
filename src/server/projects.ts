import { sql } from "./db";
import { decrypt, generateAdminToken, hashToken, isWellFormedToken, randomCode, randomSecret } from "./crypto";
import { HttpError } from "./http";

export interface Project {
  id: string;
  name: string;
  niche: string | null;
  description: string;
  ui_language: "en" | "kk" | "ru";
  default_reply_language: string;
  timezone: string;
  model: string;
  prompt: string;
  business_info: Record<string, string>;
  tone: string;
  night_behavior: string;
  working_hours: Record<string, [string, string][]>;
  booking: { enabled: boolean; slot_minutes: number; days_ahead: number };
  followups: { enabled: boolean; delays_minutes: number[]; quiet_start: string; quiet_end: string };
  handoff: { keywords: string[]; on_unknown: boolean; on_complaint: boolean };
  status: "active" | "paused";
  ai_enabled: boolean;
  hide_branding: boolean;
  own_api_key_enc: string | null;
  notify_code: string | null;
  calendar_feed_token: string | null;
  last_activity_at: Date;
  inactivity_warned_at: Date | null;
  created_at: Date;
}

export async function createProject(input: {
  name: string;
  description: string;
  niche?: string | null;
  uiLanguage: "en" | "kk" | "ru";
  timezone?: string;
  model: string;
  prompt: string;
  workingHours?: Record<string, [string, string][]>;
  ipHash?: string;
  /** Agency white-label (#216): only set after a valid pilot code. */
  hideBranding?: boolean;
}) {
  const token = generateAdminToken();
  const [p] = await sql`
    INSERT INTO projects (admin_token_hash, name, description, niche, ui_language, timezone, model, prompt, working_hours, notify_code, calendar_feed_token, created_ip_hash, hide_branding)
    VALUES (${hashToken(token)}, ${input.name}, ${input.description}, ${input.niche ?? null}, ${input.uiLanguage}, ${input.timezone || "Asia/Almaty"},
      ${input.model}, ${input.prompt}, ${sql.json(input.workingHours ?? {})}::jsonb, ${randomCode(8)}, ${randomSecret(18)}, ${input.ipHash ?? null}, ${input.hideBranding === true})
    RETURNING *`;
  await sql`INSERT INTO channels (project_id, type, status) VALUES (${p.id}, 'test', 'active')`;
  await audit(p.id, "owner", "project.created", input.hideBranding ? { agency_white_label: true } : {}, input.ipHash);
  return { project: p as unknown as Project, token };
}

/** Resolve a project by its secret admin token (only the hash is stored). */
async function projectByToken(token: string | null | undefined): Promise<Project | null> {
  if (!token || !isWellFormedToken(token)) return null;
  const [p] = await sql`SELECT * FROM projects WHERE admin_token_hash = ${hashToken(token)}`;
  return (p as unknown as Project) ?? null;
}

export async function requireProject(req: Request): Promise<Project> {
  const auth = req.headers.get("authorization");
  const token = req.headers.get("x-admin-token") || (auth?.startsWith("Bearer ") ? auth.slice(7) : null);
  const p = await projectByToken(token);
  if (!p) throw new HttpError(401, "invalid_admin_token");
  // Opening the dashboard counts as activity (inactive bots are deleted after 90 days).
  if (Date.now() - new Date(p.last_activity_at).getTime() > 60 * 60 * 1000 || p.inactivity_warned_at) {
    await sql`UPDATE projects SET last_activity_at = now(), inactivity_warned_at = NULL WHERE id = ${p.id}`;
  }
  return p;
}

export async function getProject(id: string): Promise<Project | null> {
  const [p] = await sql`SELECT * FROM projects WHERE id = ${id}`;
  return (p as unknown as Project) ?? null;
}

export async function rotateAdminToken(projectId: string) {
  const token = generateAdminToken();
  await sql`UPDATE projects SET admin_token_hash = ${hashToken(token)}, updated_at = now() WHERE id = ${projectId}`;
  // The owner rotates the token when the old one may have leaked: end every OAuth grant of the MCP connector too (#357).
  await sql`DELETE FROM oauth_tokens WHERE project_id = ${projectId}`;
  await sql`DELETE FROM oauth_codes WHERE project_id = ${projectId}`;
  await audit(projectId, "owner", "admin_token.rotated");
  return token;
}

export function ownApiKey(p: Pick<Project, "own_api_key_enc">): string | null {
  if (!p.own_api_key_enc) return null;
  try {
    return decrypt(p.own_api_key_enc);
  } catch {
    return null;
  }
}

export async function audit(projectId: string | null, actor: string, action: string, details: Record<string, unknown> = {}, ipHash?: string) {
  await sql`INSERT INTO audit_log (project_id, actor, action, details, ip_hash) VALUES (${projectId}, ${actor}, ${action}, ${sql.json(details)}::jsonb, ${ipHash ?? null})`;
}

/** Public, safe-to-return view of a project (never includes secrets). */
export function publicProject(p: Project) {
  return {
    id: p.id,
    name: p.name,
    niche: p.niche,
    description: p.description,
    ui_language: p.ui_language,
    default_reply_language: p.default_reply_language,
    timezone: p.timezone,
    model: p.model,
    prompt: p.prompt,
    business_info: p.business_info,
    tone: p.tone,
    night_behavior: p.night_behavior,
    working_hours: p.working_hours,
    booking: p.booking,
    followups: p.followups,
    handoff: p.handoff,
    status: p.status,
    ai_enabled: p.ai_enabled,
    has_own_api_key: !!p.own_api_key_enc,
    notify_code: p.notify_code,
    calendar_feed_token: p.calendar_feed_token,
    last_activity_at: p.last_activity_at,
    inactivity_warned_at: p.inactivity_warned_at,
    created_at: p.created_at,
  };
}
