import { getState, refreshStatus, startRefresh } from "@/lib/discover/service";
import { mbidOf } from "@/lib/discover/crawl";
import { unmatchedArtists } from "@/lib/discover/overview";
import { remoteUserHeader } from "@/lib/server-helpers";
import { reportStateError } from "@/lib/discover/state-error";

export const GET = reportStateError(async () => {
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

export async function POST() {
  try {
    const outcome = startRefresh(await remoteUserHeader());
    return Response.json({ status: outcome }, { status: outcome === "started" ? 202 : 409 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Refresh failed" }, { status: 503 });
  }
}
