import { NextRequest } from "next/server";
import { LISTENBRAINZ_TOKEN } from "@/lib/env";
import { RateLimited } from "@/lib/discover/listenbrainz";
import { albumsFor } from "@/lib/discover/service";

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(request: NextRequest) {
  const mbid = request.nextUrl.searchParams.get("mbid") ?? "";
  if (!MBID.test(mbid)) return Response.json({ error: "mbid must be a MusicBrainz ID" }, { status: 400 });
  if (!LISTENBRAINZ_TOKEN) return Response.json({ error: "LISTENBRAINZ_TOKEN is not set" }, { status: 503 });

  try {
    return Response.json({ albums: await albumsFor(mbid) });
  } catch (e) {
    if (e instanceof RateLimited) {
      return Response.json({ error: e.message }, { status: 429, headers: { "Retry-After": "60" } });
    }
    return Response.json({ error: e instanceof Error ? e.message : "ListenBrainz request failed" }, { status: 502 });
  }
}
