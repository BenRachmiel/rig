import { NextRequest } from "next/server";
import { folderFinder } from "@/lib/about/in-library";
import { folders, matchOf, readCredits, subject } from "@/lib/about/of";
import { creditsFor, editionFor } from "@/lib/about/rows";
import { badRequest, route } from "@/lib/api-error";
import { db } from "@/lib/db";

export const GET = route(async (request: NextRequest) => {
  const { artist, album } = subject(request.nextUrl.searchParams);
  if (!album) throw badRequest("credits are of an album");
  const { mbid, state } = await matchOf(artist, album);
  if (!mbid) return Response.json({ credits: [], edition: null });

  await readCredits(mbid, { refresh: request.nextUrl.searchParams.has("refresh") });
  const locate = folderFinder(state, await folders(""));
  return Response.json({ credits: creditsFor(db(), mbid).map(locate), edition: editionFor(db(), mbid) });
});
