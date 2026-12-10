import { NextResponse } from "next/server";
import { createProjectFromRequest, createSchema } from "@/server/create-project";
import { clientIp, handle } from "@/server/http";

export const POST = handle(async (req: Request) => {
  const input = createSchema.parse(await req.json());
  const result = await createProjectFromRequest(input, clientIp(req));
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
});
