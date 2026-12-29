/** Releases by the names in an album's tags, to fill in what the tags lack. */
import { cached, heldAnswer } from "./cache";
import type { How } from "./of";
import { failAs } from "@/lib/api-error";
import { db } from "@/lib/db";
import { buildReleaseSearchUrl, fetchMusicBrainzInTurn } from "@/lib/musicbrainz";
import type { MusicBrainzResult } from "@/types/api";

interface Release {
  id: string;
  title: string;
  date?: string;
  "artist-credit"?: { name: string }[];
  tags?: { name: string; count: number }[];
}

const LIMIT = 5;

const read = (r: Release): MusicBrainzResult => ({
  id: r.id,
  title: r.title,
  artist: r["artist-credit"]?.[0]?.name ?? "",
  year: (r.date ?? "").slice(0, 4),
  genre: [...(r.tags ?? [])].sort((a, b) => b.count - a.count)[0]?.name ?? "",
});

const partsOf = (artist: string, album: string) => [`releases/${artist}/${album}`];

/** The best matches, remembered like the rest. */
export async function releasesNamed(artist: string, album: string, { refresh, background }: How = {}): Promise<MusicBrainzResult[]> {
  const { found } = await cached<MusicBrainzResult[]>(
    db(),
    () => partsOf(artist, album),
    () =>
      failAs(502, async () => {
        const url = buildReleaseSearchUrl(artist, album, LIMIT);
        const { releases = [] } = (await fetchMusicBrainzInTurn(url, background ? { order: 0 } : {})) as { releases?: Release[] };
        return releases.map(read);
      }),
    { refresh, wait: background },
  );
  return found ?? [];
}

/** Those already looked up, asking nobody. */
export const releasesHeld = (artist: string, album: string): MusicBrainzResult[] =>
  heldAnswer<MusicBrainzResult[]>(db(), partsOf(artist, album))?.found ?? [];
