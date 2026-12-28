import { NextRequest } from "next/server";
import { cached } from "@/lib/about/cache";
import { creditsOf } from "@/lib/about/credits";
import { folderFinder } from "@/lib/about/in-library";
import { folders, matchOf, subject } from "@/lib/about/of";
import { creditsFor, saveCredits, saveMatch } from "@/lib/about/rows";
import { badRequest, failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";

export const GET = route(async (request: NextRequest) => {
  const { artist, album } = subject(request.nextUrl.searchParams);
  if (!album) throw badRequest("credits are of an album");
  const { mbid, state } = await matchOf(artist, album);
  if (!mbid) return Response.json({ credits: [] });

  saveMatch(db(), artist, album, mbid);
  // The entry says when the rows were read
  await cached<true>(
    db(),
    () => ["credits", artist, album, mbid],
    () =>
      failAs(502, async () => {
        const credits = await creditsOf(mbid);
        if (credits) saveCredits(db(), mbid, credits);
        return credits && true;
      }),
    { refresh: request.nextUrl.searchParams.has("refresh") },
  );
  const locate = folderFinder(state, await folders(""));
  return Response.json({ credits: creditsFor(db(), mbid).map(locate) });
});
