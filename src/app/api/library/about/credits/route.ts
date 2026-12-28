import { NextRequest } from "next/server";
import { cached } from "@/lib/about/cache";
import { creditsOf, type Credit } from "@/lib/about/credits";
import { folderFinder } from "@/lib/about/in-library";
import { aboutOf, folders, subject } from "@/lib/about/of";
import { badRequest, failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";

export const GET = route(async (request: NextRequest) => {
  const { artist, album } = subject(request.nextUrl.searchParams);
  if (!album) throw badRequest("credits are of an album");
  const { found, state } = await aboutOf(artist, album);
  if (!found) return Response.json({ credits: [] });

  const credits = await cached<Credit[]>(db(), () => ["credits", artist, album, found.mbid], () => failAs(502, () => creditsOf(found.mbid)));
  const locate = folderFinder(state, await folders(""));
  return Response.json({ credits: (credits.found ?? []).map(locate) });
});
