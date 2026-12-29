import { NextRequest } from "next/server";
import { badRequest, failAs, route } from "@/lib/api-error";
import { buildReleaseSearchUrl, fetchMusicBrainzInTurn } from "@/lib/musicbrainz";

export const GET = route(async (req: NextRequest) => {
  const artist = req.nextUrl.searchParams.get("artist");
  const album = req.nextUrl.searchParams.get("album");

  if (!artist || !album) throw badRequest("artist and album query params required");

  const url = buildReleaseSearchUrl(artist, album, 5);

  const data = (await failAs(502, () => fetchMusicBrainzInTurn(url))) as Record<string, unknown>;
  const releases = (data.releases ?? []) as unknown[];

  const results = releases.map((r: unknown) => {
    const rel = r as Record<string, unknown>;
    const artistCredit = rel["artist-credit"] as
      | { name: string }[]
      | undefined;
    const tags = rel.tags as { name: string; count: number }[] | undefined;
    const date = (rel.date as string) ?? "";

    return {
      id: rel.id as string,
      title: rel.title as string,
      artist: artistCredit?.[0]?.name ?? "",
      year: date.slice(0, 4),
      genre:
        tags && tags.length > 0
          ? [...tags].sort((a, b) => b.count - a.count)[0].name
          : "",
    };
  });

  return Response.json({ results });
});
