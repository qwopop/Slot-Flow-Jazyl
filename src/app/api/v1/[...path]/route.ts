import { dispatchAdmin } from "@/server/admin-api";
import { clientIp, handle, HttpError } from "@/server/http";
import { requireProject } from "@/server/projects";
import { rateLimit } from "@/server/ratelimit";
import { isV1Route } from "@/server/v1-routes";

/** Public REST API: a documented subset of the admin API. Auth: Authorization: Bearer <admin token>. */
async function run(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!isV1Route(req.method, path)) throw new HttpError(404, "not_found");
  const rl = await rateLimit(`v1-ip:${clientIp(req)}`, 120, 60);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  const p = await requireProject(req);
  return dispatchAdmin(req, p, path);
}

export const GET = handle(run);
export const PATCH = handle(run);
