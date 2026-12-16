import { cache } from "react";
import { hashToken, isWellFormedToken, safeEqual } from "./crypto";
import { sql } from "./db";
import { env } from "./env";

/**
 * Agency white-label (#216). The team issues a pilot code to each pilot agency; `/create?agency=<code>` then opens bot
 * creation without SlotFlow branding, and the bot it creates keeps no branding on its dashboard and widget.
 * Codes live in the AGENCY_PILOT_CODES secret, so nobody gets a white-label bot by editing a URL.
 */
export function isValidPilotCode(code: unknown): boolean {
  if (typeof code !== "string" || code.length < 8 || code.length > 100) return false;
  let ok = false;
  // Compare against every code so the time taken does not tell which one almost matched.
  for (const c of env.agencyPilotCodes) if (safeEqual(c, code)) ok = true;
  return ok;
}

/** Whether the bot behind this admin token hides SlotFlow branding. Cached per request (page + metadata share it). */
export const brandingForToken = cache(async (token: string): Promise<{ hidden: boolean; name: string } | null> => {
  if (!isWellFormedToken(token)) return null;
  const [p] = await sql`SELECT name, hide_branding FROM projects WHERE admin_token_hash = ${hashToken(token)}`;
  return p ? { hidden: p.hide_branding === true, name: String(p.name) } : null;
});
