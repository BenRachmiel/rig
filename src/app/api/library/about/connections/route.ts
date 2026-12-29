import { NextRequest } from "next/server";
import { missingFrom } from "@/lib/about/connections";
import { folderFinder } from "@/lib/about/in-library";
import { folders, matchOf, readTies, subject } from "@/lib/about/of";
import { tiesFor } from "@/lib/about/rows";
import { route } from "@/lib/api-error";
import { db } from "@/lib/db";

export const GET = route(async (request: NextRequest) => {
  const { artist } = subject(request.nextUrl.searchParams);
  const { mbid, state, albums } = await matchOf(artist, null);
  if (!mbid) return Response.json({ connections: [], missing: [] });

  await readTies(mbid, { refresh: request.nextUrl.searchParams.has("refresh") });
  const ties = tiesFor(db(), mbid);
  const locate = folderFinder(state, await folders(""));
  const connections = ties.connections
    .map(locate)
    .filter((c) => c.folder !== artist)
    // Those you can play first
    .sort((a, b) => Number(!!b.folder) - Number(!!a.folder));
  return Response.json({ connections, missing: missingFrom(ties.releases, albums) });
});
