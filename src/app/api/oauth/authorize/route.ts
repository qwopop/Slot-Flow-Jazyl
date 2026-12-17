import { z } from "zod";
import { handle } from "@/server/http";
import { checkAuthorizeRequest, decideAuthorization } from "@/server/oauth";

const params = (u: URL) => Object.fromEntries(u.searchParams);

/** For the consent page: who is asking. Discloses only the name the client registered itself with. */
export const GET = handle(async (req: Request) => {
  const { client, error } = await checkAuthorizeRequest(params(new URL(req.url)));
  return Response.json({ client_name: client.name, error: error ?? null }, { headers: { "Cache-Control": "no-store" } });
});

const decision = z.object({
  client_id: z.string().max(100),
  redirect_uri: z.string().max(2000),
  response_type: z.string().max(20).optional(),
  code_challenge: z.string().max(200).optional(),
  code_challenge_method: z.string().max(20).optional(),
  state: z.string().max(2000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(2000).optional(),
  approve: z.boolean(),
});

/** The owner's answer. Approving needs the bot's admin token in X-Admin-Token, exactly as the dashboard sends it. */
export const POST = handle(async (req: Request) => {
  const body = decision.parse(await req.json().catch(() => null));
  return Response.json(await decideAuthorization(req, body), { headers: { "Cache-Control": "no-store" } });
});
