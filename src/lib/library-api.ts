import type {
  LibraryEntry,
  TagData,
  ScanStatus,
  MusicBrainzResult,
  SongID3,
  AlbumWithSongsID3,
  SubsonicResponse,
} from "@/types/api";
import type { FoundLyrics } from "@/lib/lrclib";

export interface SearchResult {
  artists: { id: string; name: string; albumCount: number }[];
  albums: AlbumWithSongsID3[];
  songs: SongID3[];
}

import { trackRequest } from "@/stores/net-store";

const API = "/api/library";

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await trackRequest(fetch(`${API}${path}`, init));
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

export async function browse(
  path: string = ""
): Promise<{ entries: LibraryEntry[] }> {
  return json(`/browse?path=${encodeURIComponent(path)}`);
}

export async function entryExists(path: string): Promise<boolean> {
  const res = await fetch(`${API}/browse?path=${encodeURIComponent(path)}`);
  if (res.status === 404) return false;
  // 400 means the path is there but is not a directory
  if (res.ok || res.status === 400) return true;
  throw new Error(`${res.status} ${await res.text()}`);
}

export async function readTags(file: string): Promise<TagData> {
  return json(`/tags?file=${encodeURIComponent(file)}`);
}

export async function writeTags(
  file: string,
  tags: Record<string, string | number | null>
): Promise<void> {
  await json("/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, tags }),
  });
}

export async function findLyrics(file: string): Promise<{ title: string; lyrics: FoundLyrics }> {
  return json(`/lyrics?file=${encodeURIComponent(file)}`);
}

export async function writeLyrics(file: string, text: string): Promise<void> {
  await json("/lyrics", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, text }),
  });
}

export async function moveEntry(from: string, to: string): Promise<void> {
  await json("/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to }),
  });
}

export interface Relocation {
  /** Path to move, and where to. Equal paths mean retag only. */
  from: string;
  to: string;
  /** Files under `from` to retag before moving. */
  files: string[];
}

type Tags = Record<string, string | number | null>;

/**
 * Retag then move. Every destination is checked first, so a collision changes nothing.
 * `tags` may differ per file.
 */
export async function retagAndMove(
  relocations: Relocation[],
  tags: Tags | ((file: string) => Tags)
): Promise<void> {
  const claimed = new Set<string>();
  for (const { from, to } of relocations) {
    if (from === to) continue;
    if (claimed.has(to) || (await entryExists(to))) {
      throw new Error(`"${to}" already exists`);
    }
    claimed.add(to);
  }
  for (const { from, to, files } of relocations) {
    for (const file of files) await writeTags(file, typeof tags === "function" ? tags(file) : tags);
    if (from !== to) await moveEntry(from, to);
  }
}

export function coverUrl(file: string): string {
  return `${API}/cover?file=${encodeURIComponent(file)}`;
}

export function coverDirUrl(dir: string): string {
  return `${API}/cover?dir=${encodeURIComponent(dir)}`;
}

/** Returns the tracks whose embedded art could not be replaced. */
export async function uploadCover(dir: string, file: File): Promise<string[]> {
  const form = new FormData();
  form.set("dir", dir);
  form.set("image", file);
  const res = await fetch(`${API}/cover`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()).unchanged;
}

export const oldArtWarning = (tracks: string[]) =>
  `${tracks.length} track${tracks.length === 1 ? "" : "s"} kept the old embedded art: ${tracks.join(", ")}`;

export async function scanStatus(): Promise<ScanStatus> {
  return json("/scan");
}

export async function startScan(): Promise<ScanStatus> {
  return json("/scan", { method: "POST" });
}

export async function musicbrainzLookup(
  artist: string,
  album: string
): Promise<MusicBrainzResult[]> {
  const res = await fetch(
    `/api/library/musicbrainz?artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`
  );
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.results;
}

const SEARCH_PAGE = 500;

/** preamp's id for the album with exactly this artist and name. */
export async function findAlbumId(artist: string, album: string): Promise<string> {
  for (let offset = 0; ; offset += SEARCH_PAGE) {
    const params = new URLSearchParams({
      query: album,
      artistCount: "0",
      songCount: "0",
      albumCount: String(SEARCH_PAGE),
      albumOffset: String(offset),
    });
    const res = await fetch(`/api/reverb/search3?${params}`);
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const data: SubsonicResponse<{ searchResult3?: { album?: AlbumWithSongsID3[] } }> = await res.json();
    const page = data["subsonic-response"].searchResult3?.album ?? [];
    const match = page.find((a) => a.artist === artist && a.name === album);
    if (match) return match.id;
    if (page.length < SEARCH_PAGE) throw new Error(`"${album}" by ${artist} was not found`);
  }
}

export async function searchLibrary(query: string): Promise<SearchResult> {
  const params = new URLSearchParams({
    query,
    artistCount: "10",
    albumCount: "10",
    songCount: "20",
  });
  const res = await fetch(`/api/reverb/search3?${params}`);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const data: SubsonicResponse<{
    searchResult3?: {
      artist?: { id: string; name: string; albumCount: number }[];
      album?: AlbumWithSongsID3[];
      song?: SongID3[];
    };
  }> = await res.json();
  const result = data["subsonic-response"].searchResult3;
  return {
    artists: result?.artist ?? [],
    albums: result?.album ?? [],
    songs: result?.song ?? [],
  };
}

export async function musicbrainzCover(
  artist: string,
  album: string
): Promise<{ url: string } | null> {
  const res = await fetch(
    `${API}/musicbrainz-cover?artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}
