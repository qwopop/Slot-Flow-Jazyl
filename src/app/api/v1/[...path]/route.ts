import { dispatchAdmin } from "@/server/admin-api";
import { clientIp, handle, HttpError } from "@/server/http";
import { requireProject } from "@/server/projects";
import { rateLimit } from "@/server/ratelimit";

/** Public REST API: a documented subset of the admin API. Auth: Authorization: Bearer <admin token>. */
const ALLOWED: [string, RegExp][] = [
  ["GET", /^project$/],
  ["GET", /^conversations$/],
  ["GET", /^conversations\/[0-9a-f-]{36}$/],
  ["GET", /^leads$/],
  ["PATCH", /^leads\/[0-9a-f-]{36}$/],
  ["GET", /^bookings$/],
  ["GET", /^analytics$/],
  ["GET", /^usage$/],
];

async function run(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const joined = path.join("/");
  if (!ALLOWED.some(([m, re]) => m === req.method && re.test(joined))) throw new HttpError(404, "not_found");
  const rl = await rateLimit(`v1-ip:${clientIp(req)}`, 120, 60);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  const p = await requireProject(req);
  return dispatchAdmin(req, p, path);
}

export const GET = handle(run);
export const PATCH = handle(run);
