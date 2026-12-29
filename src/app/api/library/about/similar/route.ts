import { NextRequest } from "next/server";
import { folderFinder } from "@/lib/about/in-library";
import { folders, subject } from "@/lib/about/of";
import { route } from "@/lib/api-error";
import { mbidOf } from "@/lib/discover/crawl";
import { getState } from "@/lib/discover/service";

/** Who sounds like the artist, from the lists Discover has fetched. Nothing is asked of anyone here. */
export const GET = route(async (request: NextRequest) => {
  const { artist } = subject(request.nextUrl.searchParams);
  const state = await getState();
  const locate = folderFinder(state, await folders(""));
  const dismissed = new Set(state.dismissed);
  const similar = (state.graph[mbidOf(state, artist) ?? ""] ?? [])
    .flatMap(({ artist_mbid: mbid, name }) => (name ? [locate({ mbid, name })] : []))
    // Those turned down on Discover stay away unless you have them after all
    .filter((a) => a.folder !== artist && (a.folder || !dismissed.has(a.mbid)))
    // Those you can play first, each half still in order of likeness
    .sort((a, b) => Number(!!b.folder) - Number(!!a.folder));
  return Response.json({ similar });
});
