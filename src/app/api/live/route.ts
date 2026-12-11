import { NextResponse } from "next/server";

/** Liveness probe: the process is up and serving HTTP. Deliberately checks no dependencies. */
export async function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
