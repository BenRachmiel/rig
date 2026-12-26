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
/** MusicBrainz's title for the gaps before a hidden track. */
const SILENCE = "[silence]";
/** Said on a rip, but not part of an album's title: "(2011)", "[Limited Edition]", " - 2011". */
const EDITION_NOTE =
  /\s*[[(][^\])]*\b(?:(?:19|20)\d\d|edition|deluxe|expanded|remaster(?:ed)?|reissue|anniversary|bonus|version)\b[^\])]*[\])]|\s+-\s+(?:19|20)\d\d$/gi;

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
interface Medium {
  format?: string;
  tracks?: { title: string; length?: number | null; "artist-credit"?: Credit[] }[];
}
interface Release {
  disambiguation?: string;
  "artist-credit"?: Credit[];
  media: Medium[];
}
type Edition = Omit<Candidate, "id" | "inLibrary">;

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

/** An album's page on one of these sites. */
export interface AlbumLink {
  site: "musicbrainz" | "discogs";
  type: string;
  id: string;
}

/** The first album link in a text. */
export function albumLink(text: string): AlbumLink | null {
  const mb = /musicbrainz\.org\/(release-group|release)\/([\da-f-]{36})/i.exec(text);
  if (mb) return { site: "musicbrainz", type: mb[1].toLowerCase(), id: mb[2].toLowerCase() };
  const discogs = /discogs\.com\/(?:[a-z-]+\/)?(master|release)\/(\d+)/i.exec(text);
  return discogs && { site: "discogs", type: discogs[1].toLowerCase(), id: discogs[2] };
}

/** "Artist - Album", or only an album. */
export function parseName(name: string): AlbumQuery {
  const split = name.indexOf(" - ");
  if (split > 0) return { artist: name.slice(0, split).trim(), album: name.slice(split + 3).trim() };
  return { artist: null, album: name };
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
  return parseName(name || folder.path);
}

async function searchAlbums({ artist, album }: AlbumQuery, signal: AbortSignal): Promise<ReleaseGroup[]> {
  const plain = album.replace(EDITION_NOTE, "").trim() || album;
  const attempts = [{ artist, album }, { artist, album: plain }, { artist: null, album: plain }];
  const tried = new Set<string>();
  for (const query of attempts) {
    const key = JSON.stringify(query);
    if (tried.has(key)) continue;
    tried.add(key);
    const found = await searchExactly(query, signal);
    if (found.length) return found;
  }
  return [];
}

async function searchExactly({ artist, album }: AlbumQuery, signal: AbortSignal): Promise<ReleaseGroup[]> {
  const terms = [`releasegroup:"${escapeLucene(album)}"`, "(primarytype:album OR primarytype:ep)"];
  if (artist) terms.unshift(`artist:"${escapeLucene(artist)}"`);
  const url = `${API}/release-group?query=${encodeURIComponent(terms.join(" AND "))}&fmt=json&limit=10`;
  const found = (await get<{ "release-groups"?: ReleaseGroup[] }>(url, signal))["release-groups"] ?? [];
  // Between equal matches, a plain album goes before a live one or a compilation
  const extras = (g: ReleaseGroup) => g["secondary-types"]?.length ?? 0;
  found.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || extras(a) - extras(b));
  const same = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();
  const namesakes = found
    .slice(MAX_ALBUMS)
    .filter((g) => same(g.title, album) && same(credit(g["artist-credit"]), artist));
  return [...found.slice(0, MAX_ALBUMS), ...namesakes.slice(0, MAX_NAMESAKES)];
}

const orNone = (e: unknown) => {
  if (e instanceof MusicBrainzError && e.status === 404) return null;
  throw e;
};

/** The album a link leads to. MusicBrainz knows many Discogs pages, so Discogs itself is not asked. */
async function linkedAlbum({ site, type, id }: AlbumLink, signal: AbortSignal): Promise<ReleaseGroup[]> {
  interface Relations {
    relations?: { release_group?: { id: string }; release?: { id: string } }[];
  }
  if (site === "discogs") {
    const page = encodeURIComponent(`https://www.discogs.com/${type}/${id}`);
    const rels = type === "master" ? "release-group-rels" : "release-rels";
    const known = await get<Relations>(`${API}/url?resource=${page}&inc=${rels}&fmt=json`, signal).catch(orNone);
    for (const { release_group, release } of known?.relations ?? []) {
      if (release_group) return linkedAlbum({ site: "musicbrainz", type: "release-group", id: release_group.id }, signal);
      if (release) return linkedAlbum({ site: "musicbrainz", type: "release", id: release.id }, signal);
    }
    return [];
  }
  if (type === "release") {
    const release = await get<{ "release-group": { id: string } }>(`${API}/release/${id}?inc=release-groups&fmt=json`, signal).catch(orNone);
    return release ? linkedAlbum({ site, type: "release-group", id: release["release-group"].id }, signal) : [];
  }
  const group = await get<ReleaseGroup>(`${API}/release-group/${id}?inc=artist-credits&fmt=json`, signal).catch(orNone);
  return group ? [group] : [];
}

/** "2 × CD, 10 + 3 tracks (deluxe edition)" */
function describeEdition(media: Medium[], note?: string): string {
  const formats = new Map<string, number>();
  for (const { format = "Disc" } of media) formats.set(format, (formats.get(format) ?? 0) + 1);
  const discs = [...formats].map(([format, n]) => (n > 1 ? `${n} × ${format}` : format)).join(" + ");
  return `${discs}, ${media.map((m) => m.tracks!.length).join(" + ")} tracks${note ? ` (${note})` : ""}`;
}

/** An album's track lists, most common first. `sizes` are the track counts of the rips it may be for. */
async function editions(group: ReleaseGroup, sizes: number[], signal: AbortSignal): Promise<Edition[]> {
  const url = `${API}/release?release-group=${group.id}&inc=recordings+artist-credits&status=official&limit=50&fmt=json`;
  const { releases = [] } = await get<{ releases?: Release[] }>(url, signal);
  const byShape = new Map<string, { count: number; release: Release; media: Medium[] }>();
  for (const release of releases) {
    const whole = release.media.filter((m) => m.tracks?.length && !/DVD|Blu-ray/.test(m.format ?? ""));
    // Rips leave the silence out, and number on without it
    const ripped = sizes.includes(whole.flatMap((m) => m.tracks!).length);
    const media = ripped
      ? whole
      : whole.map((m) => ({ ...m, tracks: m.tracks!.filter((t) => t.title !== SILENCE) })).filter((m) => m.tracks.length);
    if (!media.length) continue;
    const shape = media.map((m) => m.tracks!.length).join("+");
    const seen = byShape.get(shape);
    if (seen) seen.count++;
    else byShape.set(shape, { count: 1, release, media });
  }
  return [...byShape.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ release, media }) => ({
      releaseGroup: group.id,
      type: [group["primary-type"] ?? "Album", ...(group["secondary-types"] ?? [])].join("+"),
      edition: describeEdition(media, release.disambiguation),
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

const albumsFor = (wanted: AlbumQuery | AlbumLink, signal: AbortSignal) =>
  "site" in wanted ? linkedAlbum(wanted, signal) : searchAlbums(wanted, signal);

type InLibrary = (artist: string, album: string) => Promise<boolean>;

/** The usual editions, and the likeliest one with as many tracks as a rip. */
function worthOffering(all: Edition[], sizes: number[]): Edition[] {
  const usual = all.slice(0, MAX_EDITIONS);
  const fitting = all.find((e) => sizes.includes(e.tracks.length));
  return fitting && !usual.includes(fitting) ? [...usual, fitting] : usual;
}

/**
 * Adds what a search or a link finds to `known`, skipping albums already there. `sizes` are the track
 * counts of the rips to match. Returns how many were added.
 */
export async function addCandidates(
  known: Candidate[],
  wanted: AlbumQuery | AlbumLink,
  sizes: number[],
  inLibrary: InLibrary,
  signal: AbortSignal,
): Promise<number> {
  const before = known.length;
  for (const group of await albumsFor(wanted, signal)) {
    if (known.some((c) => c.releaseGroup === group.id)) continue;
    for (const edition of worthOffering(await editions(group, sizes, signal), sizes)) {
      const owned = await inLibrary(edition.artist, edition.album);
      known.push({ id: `R${known.length + 1}`, ...edition, inLibrary: owned });
    }
  }
  return known.length - before;
}

/** Every edition of the albums that a search or a link finds, for the owner to pick from. */
export async function findEditions(
  wanted: AlbumQuery | AlbumLink,
  sizes: number[],
  inLibrary: InLibrary,
  signal: AbortSignal,
): Promise<Omit<Candidate, "id">[]> {
  const found: Omit<Candidate, "id">[] = [];
  for (const group of await albumsFor(wanted, signal)) {
    for (const edition of await editions(group, sizes, signal)) {
      found.push({ ...edition, inLibrary: await inLibrary(edition.artist, edition.album) });
    }
  }
  return found;
}
