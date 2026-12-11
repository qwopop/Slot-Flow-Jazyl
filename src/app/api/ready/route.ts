import { NextResponse } from "next/server";
import { checkReady } from "@/server/lifecycle";

/** Readiness probe: 200 when the database answers and the process is not shutting down, otherwise 503. */
export async function GET() {
  const r = await checkReady();
  return NextResponse.json(
    { status: r.ready ? "ok" : "unavailable", database: r.database, draining: r.draining },
    { status: r.ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
