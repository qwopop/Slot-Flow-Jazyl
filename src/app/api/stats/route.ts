import { NextResponse } from "next/server";
import { lastNightAnswers, monthlyStats } from "@/server/engine/stats";
import { handle } from "@/server/http";

export const GET = handle(async () => {
  const [night, month] = await Promise.all([lastNightAnswers(), monthlyStats()]);
  return NextResponse.json({ ...night, ...month }, { headers: { "Cache-Control": "public, max-age=300" } });
});
