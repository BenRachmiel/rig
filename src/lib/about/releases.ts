/** Releases of an album, to fill in what its tags lack: by the names in them, or of the release group it is matched to. */
import { cached, cacheOptions, heldAnswer, type How } from "./cache";
import { earliestFirst } from "./credits";
import { matchFor } from "./rows";
import { failAs } from "@/lib/api-error";
import { db } from "@/lib/db";
import { cleanFilename } from "@/lib/folder-name";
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

const partsOf = (artist: string, album: string, releaseGroup?: string) => [`releases/${artist}/${album}`, ...(releaseGroup ? [releaseGroup] : [])];

/** The release group an album is matched to. Matches are filed by folder, and preamp's names are the tags'. */
const groupOf = (artist: string, album: string) => matchFor(db(), cleanFilename(artist), cleanFilename(album));

/** Remembered like the rest, apart for each way of asking. None at all is remembered as a miss. */
const releases = (artist: string, album: string, how: How, releaseGroup?: string) =>
  cached<MusicBrainzResult[]>(
    db(),
    () => partsOf(artist, album, releaseGroup),
    () =>
      failAs(502, async () => {
        const url = releaseGroup ? buildReleaseGroupSearchUrl(releaseGroup, GROUP_LIMIT) : buildReleaseSearchUrl(artist, album, LIMIT);
        const turn = how.background ? { order: 0 } : {};
        const { releases = [] } = (await fetchMusicBrainzInTurn(url, turn)) as { releases?: Release[] };
        // A search by name is in order of likeness; the releases of one group are all alike
        const best = releaseGroup ? [...releases].sort(earliestFirst).slice(0, LIMIT) : releases;
        // Few releases of a group are tagged, so one without takes what the others say
        const shared = releaseGroup ? topTag(releases.flatMap((r) => r.tags ?? [])) : "";
        return best.length ? best.map(read).map((r) => ({ ...r, genre: r.genre || shared })) : null;
      }),
    cacheOptions(how),
  );

/** The best matches for the names, whatever the album is matched to: the way past a wrong match. */
export const releasesNamed = (artist: string, album: string, how: How = {}) => releases(artist, album, how);

/** Those of the release group the album is matched to, or by name when there is no match or it has none. */
export async function releasesMatched(artist: string, album: string, how: How = {}) {
  const group = groupOf(artist, album);
  if (group) {
    const answer = await releases(artist, album, how, group);
    if (answer.found) return answer;
  }
  return releases(artist, album, how);
}

/** Those already looked up, asking nobody. */
export function releasesHeld(artist: string, album: string): MusicBrainzResult[] {
  const held = (group?: string) => heldAnswer<MusicBrainzResult[]>(db(), partsOf(artist, album, group))?.found;
  const group = groupOf(artist, album);
  return (group && held(group)) || held() || [];
}
