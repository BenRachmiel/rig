import { NextRequest } from "next/server";
import { searchArtists } from "@/lib/discover/artist-search";

const MAX_NAME = 120;

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name")?.trim() ?? "";
  if (!name || name.length > MAX_NAME) {
    return Response.json({ error: `name must be 1-${MAX_NAME} characters` }, { status: 400 });
  }
  try {
    return Response.json({ candidates: await searchArtists(name) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "MusicBrainz request failed" }, { status: 502 });
  }
}
