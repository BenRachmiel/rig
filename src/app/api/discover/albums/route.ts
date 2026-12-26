import { NextRequest } from "next/server";
import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { LISTENBRAINZ_TOKEN } from "@/lib/env";
import { RateLimited } from "@/lib/discover/listenbrainz";
import { albumsFor } from "@/lib/discover/service";

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const GET = route(async (request: NextRequest) => {
  const mbid = request.nextUrl.searchParams.get("mbid") ?? "";
  if (!MBID.test(mbid)) throw badRequest("mbid must be a MusicBrainz ID");
  if (!LISTENBRAINZ_TOKEN) throw new ApiError("LISTENBRAINZ_TOKEN is not set", 503);

  try {
    return Response.json({ albums: await failAs(502, () => albumsFor(mbid)) });
  } catch (e) {
    if (!(e instanceof ApiError && e.cause instanceof RateLimited)) throw e;
    return Response.json({ error: e.message }, { status: 429, headers: { "Retry-After": "60" } });
  }
});
