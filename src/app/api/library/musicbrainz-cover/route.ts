import { NextRequest } from "next/server";
import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { buildReleaseSearchUrl, fetchMusicBrainzInTurn } from "@/lib/musicbrainz";

export const GET = route(async (req: NextRequest) => {
  const artist = req.nextUrl.searchParams.get("artist");
  const album = req.nextUrl.searchParams.get("album");

  if (!artist || !album) throw badRequest("artist and album query params required");

  const url = buildReleaseSearchUrl(artist, album, 1);

  const data = (await failAs(502, () => fetchMusicBrainzInTurn(url))) as Record<string, unknown>;
  const releases = (data.releases ?? []) as unknown[];

  if (releases.length === 0) throw new ApiError("No release found", 404);

  const rel = releases[0] as Record<string, unknown>;
  const id = rel.id as string;

  return Response.json({
    url: `https://coverartarchive.org/release/${id}/front-250`,
  });
});
