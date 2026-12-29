import { NextRequest } from "next/server";
import { releasesHeld, releasesNamed } from "@/lib/about/releases";
import { badRequest, route } from "@/lib/api-error";

/** Asks again each time, as someone pressed a button for it. With `held`, only what is already known, asking nobody. */
export const GET = route(async (req: NextRequest) => {
  const query = req.nextUrl.searchParams;
  const artist = query.get("artist");
  const album = query.get("album");
  if (!artist || !album) throw badRequest("artist and album query params required");
  const results = query.has("held") ? releasesHeld(artist, album) : ((await releasesNamed(artist, album, { refresh: true })).found ?? []);
  return Response.json({ results });
});
