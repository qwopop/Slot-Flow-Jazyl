import { NextResponse } from "next/server";
import { sql } from "@/server/db";
import { env } from "@/server/env";

export async function GET() {
  const out: Record<string, unknown> = { time: new Date().toISOString(), ai: env.killSwitch ? "paused" : env.llmProvider };
  let ok = true;
  try {
    await sql`SELECT 1`;
    out.database = "ok";
    const [hb] = await sql`SELECT beat_at FROM heartbeats WHERE name = 'worker'`;
    const age = hb ? (Date.now() - new Date(hb.beat_at).getTime()) / 1000 : null;
    out.worker = age !== null && age < 60 ? "ok" : "down";
    out.worker_last_beat_seconds = age === null ? null : Math.round(age);
    const [q] = await sql`SELECT count(*)::int AS n FROM jobs WHERE status = 'pending' AND run_at <= now() - interval '1 minute'`;
    out.queue_backlog = q.n;
    if (out.worker !== "ok") ok = false;
  } catch {
    out.database = "down";
    ok = false;
  }
  out.status = ok ? "ok" : "degraded";
  return NextResponse.json(out, { status: out.database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
