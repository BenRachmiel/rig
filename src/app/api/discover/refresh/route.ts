import { getState, refreshStatus, startRefresh } from "@/lib/discover/service";
import { mbidOf } from "@/lib/discover/crawl";
import { unmatchedArtists } from "@/lib/discover/overview";
import { remoteUserHeader } from "@/lib/server-helpers";
import { failAs, route } from "@/lib/api-error";

export const GET = route(async () => {
  const state = await getState();
  const resolved = state.library.filter((a) => mbidOf(state, a)).length;
  const listsFetched = Object.keys(state.fetched).length;
  return Response.json({
    ...refreshStatus(),
    library: state.library.length,
    resolved,
    listsFetched,
    photosHeld: state.library.filter((a) => state.photos[a]?.hash).length,
    unmatched: unmatchedArtists(state),
    overrides: state.overrides,
  });
});

export const POST = route(async () => {
  const user = await remoteUserHeader();
  const outcome = await failAs(503, () => startRefresh(user));
  return Response.json({ status: outcome }, { status: outcome === "started" ? 202 : 409 });
});
