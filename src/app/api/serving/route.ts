import { NextResponse } from "next/server";
import { isServing } from "@/server/lifecycle";

/**
 * Service readiness probe: 200 unless this process is shutting down. It never touches the database, so a failover or a slow
 * database does not take every replica out of rotation. `/api/ready` keeps the database check for deploy smoke tests and alerts.
 */
export async function GET() {
  const serving = isServing();
  return NextResponse.json(
    { status: serving ? "ok" : "draining", draining: !serving },
    { status: serving ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
