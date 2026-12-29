/** Lyrics from LRCLIB. No key needed. Server only. */
import { wordSet } from "@/lib/ingest/names";
import { INSTRUMENTAL, parseLrc, type LyricsInFile } from "@/lib/lyrics";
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

/** `text` is what to write: LRC when synced, and empty when there is nothing new. */
export interface FoundLyrics {
  state: "synced" | "plain" | "instrumental" | "missing";
  text: string;
}

/** Lyrics picked by hand, with what LRCLIB says they belong to. */
export interface PickedLyrics extends FoundLyrics {
  title: string;
  artist: string;
  sec: number;
}

interface Entry {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

async function get<T>(path: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<T | null> {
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

function read(entry: Entry, song: Pick<Song, "sec">): FoundLyrics | null {
  const lines = parseLrc(entry.syncedLyrics ?? "");
  if (lines.length && lines.at(-1)!.start <= (song.sec + SAME_LENGTH_SEC) * 1000) {
    return { state: "synced", text: entry.syncedLyrics!.trim() };
  }
  if (entry.plainLyrics?.trim()) return { state: "plain", text: entry.plainLyrics.trim() };
  return entry.instrumental ? { state: "instrumental", text: INSTRUMENTAL } : null;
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

const TRACK_LINK = /^(?:https?:\/\/)?(?:www\.)?lrclib\.net\/(?:tracks|api\/get)\/(\d+)\/?(?:[?#].*)?$/i;

/** The track a link to LRCLIB leads to, or null when it is not one. */
export const trackOfLink = (link: string): string | null => TRACK_LINK.exec(link.trim())?.[1] ?? null;

/** One track of LRCLIB as it is, or null when it has none by that id. Whether it fits is for whoever picked it to say. */
export async function lyricsById(id: string, signal?: AbortSignal): Promise<PickedLyrics | null> {
  const entry = await get<Entry>(`get/${id}`, {}, signal);
  if (!entry) return null;
  const lyrics = read(entry, { sec: Infinity }) ?? { state: "missing", text: "" };
  return { ...lyrics, title: entry.trackName, artist: entry.artistName, sec: Math.round(entry.duration) };
}

/** Lyrics for a file, asking LRCLIB only if that could improve on what the file has. */
export async function improveLyrics(had: LyricsInFile, find: () => Promise<FoundLyrics>): Promise<FoundLyrics> {
  if (had === "synced" || had === "instrumental") return { state: had, text: "" };
  const found = await find();
  return had === "plain" && found.state !== "synced" ? { state: "plain", text: "" } : found;
}
