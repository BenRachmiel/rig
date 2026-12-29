/** What publicizing now would make public. Nothing is stored. */
import { failAs, route } from "@/lib/api-error";
import { preampHeaders } from "@/lib/identity";
import { takeSnapshot } from "@/lib/public-stats";

export const GET = route(async (request: Request) => {
  const snapshot = await failAs(502, () => takeSnapshot(preampHeaders(request.headers)));
  return Response.json({ snapshot });
});
