import { NextRequest } from "next/server";
import { cached } from "@/lib/about/cache";
import { missingFrom, tiesOf, type Ties } from "@/lib/about/connections";
import { folderFinder } from "@/lib/about/in-library";
import { aboutOf, folders, subject } from "@/lib/about/of";
import { failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";

export const GET = route(async (request: NextRequest) => {
  const { artist } = subject(request.nextUrl.searchParams);
  const { found, state, albums } = await aboutOf(artist, null);
  if (!found) return Response.json({ connections: [], missing: [] });

  const ties = await cached<Ties>(db(), () => ["connections", artist, found.mbid, ""], () => failAs(502, () => tiesOf(found.mbid)));
  const locate = folderFinder(state, await folders(""));
  const connections = (ties.found?.connections ?? [])
    .map(locate)
    .filter((c) => c.folder !== artist)
    // Those you can play first
    .sort((a, b) => Number(!!b.folder) - Number(!!a.folder));
  return Response.json({ connections, missing: missingFrom(ties.found?.releases ?? [], albums) });
});
