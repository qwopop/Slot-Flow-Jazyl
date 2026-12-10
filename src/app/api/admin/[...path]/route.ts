import { dispatchAdmin } from "@/server/admin-api";
import { handle } from "@/server/http";
import { requireProject } from "@/server/projects";

async function run(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const p = await requireProject(req);
  return dispatchAdmin(req, p, path);
}

export const GET = handle(run);
export const POST = handle(run);
export const PUT = handle(run);
export const PATCH = handle(run);
export const DELETE = handle(run);
