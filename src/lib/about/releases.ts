/** Releases of an album, to fill in what its tags lack: by the names in them, or of the release group it is matched to. */
import { cached, heldAnswer } from "./cache";
import { earliestFirst } from "./credits";
import type { How } from "./of";
import { failAs } from "@/lib/api-error";
import { db } from "@/lib/db";
import { buildReleaseGroupSearchUrl, buildReleaseSearchUrl, fetchMusicBrainzInTurn } from "@/lib/musicbrainz";
import type { MusicBrainzResult } from "@/types/api";

interface Release {
  id: string;
  title: string;
  date?: string;
  "artist-credit"?: { name: string }[];
  tags?: { name: string; count: number }[];
}

const LIMIT = 5;
/** The most MusicBrainz lists at once, to find a group's earliest among. */
const GROUP_LIMIT = 100;

const topTag = (tags: { name: string; count: number }[] = []) => [...tags].sort((a, b) => b.count - a.count)[0]?.name ?? "";

const read = (r: Release): MusicBrainzResult => ({
  id: r.id,
  title: r.title,
  artist: r["artist-credit"]?.[0]?.name ?? "",
  year: (r.date ?? "").slice(0, 4),
  genre: topTag(r.tags),
});

export const STALE = "Could not refresh, so the old answer was kept";

const partsOf = (artist: string, album: string) => [`releases/${artist}/${album}`];

/** The best matches, remembered like the rest. No match at all is remembered as a miss. */
export async function releasesNamed(
  artist: string,
  album: string,
  { refresh, background, gaps, releaseGroup }: How & { releaseGroup?: string } = {},
): Promise<MusicBrainzResult[]> {
  const { found, failed } = await cached<MusicBrainzResult[]>(
    db(),
    () => partsOf(artist, album),
    () =>
      failAs(502, async () => {
        const url = releaseGroup ? buildReleaseGroupSearchUrl(releaseGroup, GROUP_LIMIT) : buildReleaseSearchUrl(artist, album, LIMIT);
        const { releases = [] } = (await fetchMusicBrainzInTurn(url, background ? { order: 0 } : {})) as { releases?: Release[] };
        // A search by name is in order of likeness; the releases of one group are all alike
        const best = releaseGroup ? [...releases].sort(earliestFirst).slice(0, LIMIT) : releases;
        // Few releases of a group are tagged, so one without takes what the others say
        const shared = releaseGroup ? topTag(releases.flatMap((r) => r.tags ?? [])) : "";
        return best.length ? best.map(read).map((r) => ({ ...r, genre: r.genre || shared })) : null;
      }),
    { refresh, wait: background, gaps },
  );
  // Someone who asked in person makes do with the old answer; a run has to say it did not get a new one
  if (failed && background) throw new Error(STALE);
  return found ?? [];
}

/** Those already looked up, asking nobody. */
export const releasesHeld = (artist: string, album: string): MusicBrainzResult[] =>
  heldAnswer<MusicBrainzResult[]>(db(), partsOf(artist, album))?.found ?? [];
