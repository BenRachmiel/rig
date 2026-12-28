import { failAs, route } from "@/lib/api-error";
import { preampHeaders } from "@/lib/identity";
import { whoami } from "@/lib/whoami";

/** Who is signed in, for the UI. What they may do is enforced in proxy.ts and preamp. */
export const GET = route(async (request: Request) => {
  const me = await failAs(502, () => whoami(preampHeaders(request.headers)));
  return Response.json(me, { headers: { "cache-control": "no-store" } });
});
