/** Album candidates from MusicBrainz. Server only. */
import path from "node:path";
import { escapeLucene, fetchMusicBrainz, MusicBrainzError } from "@/lib/musicbrainz";
import { isDiscFolder } from "./survey";
import type { Candidate, InboxFolder } from "./types";

const API = "https://musicbrainz.org/ws/2";
/** MusicBrainz allows about one request a second. */
const INTERVAL_MS = 1100;
const RETRIES = 6;
const MAX_WAIT_MS = 20_000;
/** Answers kept, so that scanning again is quick. */
const CACHE_SIZE = 60;
const MAX_ALBUMS = 3;
/** Extra albums when an artist has several of one name (Weezer, Peter Gabriel). */
const MAX_NAMESAKES = 5;
const MAX_EDITIONS = 2;

interface Credit {
  name: string;
  joinphrase?: string;
}
interface ReleaseGroup {
  id: string;
  title: string;
  score?: number;
  "primary-type"?: string;
  "secondary-types"?: string[];
  "first-release-date"?: string;
  "artist-credit"?: Credit[];
}
interface Release {
  "artist-credit"?: Credit[];
  media: { format?: string; tracks?: { title: string; length?: number | null; "artist-credit"?: Credit[] }[] }[];
}

const credit = (credits: Credit[] = []) => credits.map((c) => c.name + (c.joinphrase ?? "")).join("").trim();

let queue: Promise<unknown> = Promise.resolve();
const cache = new Map<string, unknown>();

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One request at a time, spaced out; a busy server is asked again after a longer wait. */
async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  if (cache.has(url)) return cache.get(url) as T;
  for (let attempt = 0; ; attempt++) {
    const turn = queue;
    queue = turn.then(() => pause(INTERVAL_MS));
    await turn;
    signal.throwIfAborted();
    try {
      const answer = await fetchMusicBrainz(url);
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
      cache.set(url, answer);
      return answer as T;
    } catch (e) {
      if (!(e instanceof MusicBrainzError && e.status === 503) || attempt >= RETRIES) throw e;
      await pause(Math.min(INTERVAL_MS * 2 ** (attempt + 1), MAX_WAIT_MS));
    }
  }
}

export interface AlbumQuery {
  artist: string | null;
  album: string;
}

/** The artist and album a folder seems to hold, from its tags or else its name. */
export function guessAlbum(folder: InboxFolder): AlbumQuery {
  const tags = folder.tracks[0]?.tags;
  if (tags?.album) return { artist: tags.albumArtist ?? tags.artist, album: tags.album };
  const name = folder.path
    .split(path.sep)
    .filter((part) => !isDiscFolder(part))
    .pop()!
    .replace(/[[(][^\])]*[\])]/g, "")
    .trim()
    .replace(/^(19|20)\d\d\s*-\s*/, "")
    .replace(/^[\s-]+|[\s-]+$/g, "");
  const split = name.indexOf(" - ");
  if (split > 0) return { artist: name.slice(0, split).trim(), album: name.slice(split + 3).trim() };
  return { artist: null, album: name || folder.path };
}

async function searchAlbums({ artist, album }: AlbumQuery, signal: AbortSignal): Promise<ReleaseGroup[]> {
  const terms = [`releasegroup:"${escapeLucene(album)}"`, "(primarytype:album OR primarytype:ep)"];
  if (artist) terms.unshift(`artist:"${escapeLucene(artist)}"`);
  const url = `${API}/release-group?query=${encodeURIComponent(terms.join(" AND "))}&fmt=json&limit=10`;
  const found = (await get<{ "release-groups"?: ReleaseGroup[] }>(url, signal))["release-groups"] ?? [];
  if (!found.length && artist) return searchAlbums({ artist: null, album }, signal);
  // Between equal matches, a plain album goes before a live one or a compilation
  const extras = (g: ReleaseGroup) => g["secondary-types"]?.length ?? 0;
  found.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || extras(a) - extras(b));
  const same = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();
  const namesakes = found
    .slice(MAX_ALBUMS)
    .filter((g) => same(g.title, album) && same(credit(g["artist-credit"]), artist));
  return [...found.slice(0, MAX_ALBUMS), ...namesakes.slice(0, MAX_NAMESAKES)];
}

/** An album's usual track lists, most common first. */
async function editions(group: ReleaseGroup, signal: AbortSignal): Promise<Omit<Candidate, "id" | "inLibrary">[]> {
  const url = `${API}/release?release-group=${group.id}&inc=recordings+artist-credits&status=official&limit=50&fmt=json`;
  const { releases = [] } = await get<{ releases?: Release[] }>(url, signal);
  const byShape = new Map<string, { count: number; release: Release; media: Release["media"] }>();
  for (const release of releases) {
    const media = release.media.filter((m) => m.tracks?.length && !/DVD|Blu-ray/.test(m.format ?? ""));
    if (!media.length) continue;
    const shape = media.map((m) => m.tracks!.length).join("+");
    const seen = byShape.get(shape);
    if (seen) seen.count++;
    else byShape.set(shape, { count: 1, release, media });
  }
  return [...byShape.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_EDITIONS)
    .map(({ release, media }) => ({
      releaseGroup: group.id,
      type: [group["primary-type"] ?? "Album", ...(group["secondary-types"] ?? [])].join("+"),
      artist: credit(release["artist-credit"]),
      album: group.title.trim(),
      year: (group["first-release-date"] ?? "").slice(0, 4),
      tracks: media.flatMap((m, disc) =>
        m.tracks!.map((t, i) => ({
          position: `${disc + 1}-${i + 1}`,
          title: t.title.trim(),
          artist: credit(t["artist-credit"]) || credit(release["artist-credit"]),
          sec: Math.round((t.length ?? 0) / 1000),
        })),
      ),
    }));
}

/** Adds what a search finds to `known`, skipping albums already there. Returns how many were added. */
export async function addCandidates(
  known: Candidate[],
  query: AlbumQuery,
  inLibrary: (artist: string, album: string) => Promise<boolean>,
  signal: AbortSignal,
): Promise<number> {
  const before = known.length;
  for (const group of await searchAlbums(query, signal)) {
    if (known.some((c) => c.releaseGroup === group.id)) continue;
    for (const edition of await editions(group, signal)) {
      known.push({ id: `R${known.length + 1}`, ...edition, inLibrary: await inLibrary(edition.artist, edition.album) });
    }
  }
  return known.length - before;
}
