import { sql } from "@/server/db";
import { bookingsIcs } from "@/server/engine/booking";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return new Response("Not found", { status: 404 });
  const [p] = await sql`SELECT id, name FROM projects WHERE calendar_feed_token = ${token}`;
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(await bookingsIcs(p.id, p.name), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" } });
}
