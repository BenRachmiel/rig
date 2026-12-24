/** Lyrics from LRCLIB. No key needed. Server only. */
import { wordSet } from "@/lib/ingest/names";
import { parseLrc } from "@/lib/lyrics";
import { USER_AGENT } from "@/lib/musicbrainz";

const BASE = "https://lrclib.net/api";
const TIMEOUT_MS = 20_000;
/** Lyrics timed for another edit or a live take are worse than none. */
const SAME_LENGTH_SEC = 3;

export interface Song {
  artist: string;
  title: string;
  album: string;
  sec: number;
}

/** `text` is LRC when synced, and empty when there is nothing to show. */
export interface FoundLyrics {
  state: "synced" | "plain" | "instrumental" | "missing";
  text: string;
}

interface Entry {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T | null> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(`${BASE}/${path}?${new URLSearchParams(params)}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB returned ${res.status}`);
  return res.json();
}

/** "Tom Petty" is also "Tom Petty and the Heartbreakers", but a title has to match in full. */
function isSong(entry: Entry, song: Song): boolean {
  const [title, wanted] = [wordSet(entry.trackName), wordSet(song.title)];
  const [artist, other] = [wordSet(entry.artistName), wordSet(song.artist)].sort((a, b) => a.size - b.size);
  return (
    title.size === wanted.size && [...wanted].every((w) => title.has(w)) &&
    artist.size > 0 && [...artist].every((w) => other.has(w)) &&
    Math.abs(entry.duration - song.sec) <= SAME_LENGTH_SEC
  );
}

function read(entry: Entry, song: Song): FoundLyrics | null {
  const lines = parseLrc(entry.syncedLyrics ?? "");
  if (lines.length && lines.at(-1)!.start <= (song.sec + SAME_LENGTH_SEC) * 1000) {
    return { state: "synced", text: entry.syncedLyrics!.trim() };
  }
  if (entry.plainLyrics?.trim()) return { state: "plain", text: entry.plainLyrics.trim() };
  return entry.instrumental ? { state: "instrumental", text: "" } : null;
}

export async function findLyrics(song: Song, signal?: AbortSignal): Promise<FoundLyrics> {
  const names = { artist_name: song.artist, track_name: song.title };
  const usable = (entries: Entry[]) => entries.filter((e) => isSong(e, song)).flatMap((e) => read(e, song) ?? []);

  const exact = await get<Entry>("get", { ...names, album_name: song.album, duration: String(song.sec) }, signal);
  const [first] = usable(exact ? [exact] : []);
  if (first && first.state !== "plain") return first;
  // Another release of the same recording may have what this one lacks
  const found = [...(first ? [first] : []), ...usable((await get<Entry[]>("search", names, signal)) ?? [])];
  for (const state of ["synced", "plain", "instrumental"] as const) {
    const match = found.find((f) => f.state === state);
    if (match) return match;
  }
  return { state: "missing", text: "" };
}
