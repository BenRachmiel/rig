/** What publicizing now would make public. Nothing is stored. */
import { failAs, route } from "@/lib/api-error";
import { preampHeaders } from "@/lib/identity";
import { clockOf, takeSnapshot } from "@/lib/public-stats";

export const GET = route(async (request: Request) => {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const snapshot = await failAs(502, () =>
    takeSnapshot(preampHeaders(request.headers), query.showWhen === "true", clockOf(query)),
  );
  return Response.json({ snapshot });
});
