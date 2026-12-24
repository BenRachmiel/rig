/** Finds lyrics for staged albums, and says which tracks go without. Server only. */
import { findLyrics, type FoundLyrics } from "@/lib/lrclib";
import type { InboxTrack, StagedAlbum, StagedTrack, TrackLyrics } from "./types";

const AT_ONCE = 4;

/** Answers since the last scan, so staging again does not ask again. */
export type LyricsCache = Map<string, FoundLyrics>;

async function lookUp(track: StagedTrack, had: InboxTrack["lyrics"], cache: LyricsCache, signal?: AbortSignal): Promise<TrackLyrics> {
  if (had === "synced") return { state: "synced", text: "" };
  const { title, artist, album } = track.after;
  const song = { title: title!, artist: artist!, album: album!, sec: track.sec };
  const key = JSON.stringify(song);
  try {
    const found = cache.get(key) ?? (await findLyrics(song, signal));
    cache.set(key, found);
    return had === "plain" && found.state !== "synced" ? { state: "plain", text: "" } : found;
  } catch (e) {
    if (signal?.aborted) throw e;
    console.error(`lyrics for ${title}:`, e);
    return { state: "failed", text: "" };
  }
}

const GAPS: [TrackLyrics["state"], string][] = [
  ["missing", "No lyrics found for"],
  ["plain", "Lyrics without timing for"],
  ["failed", "Lyrics could not be looked up (scan again to retry) for"],
];

export async function addLyrics(albums: StagedAlbum[], inbox: InboxTrack[], cache: LyricsCache, signal?: AbortSignal) {
  const had = new Map(inbox.map((t) => [t.id, t.lyrics]));
  const waiting = albums.flatMap((a) => a.tracks);
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let track = waiting.shift(); track; track = waiting.shift()) {
        track.lyrics = await lookUp(track, had.get(track.id) ?? null, cache, signal);
      }
    }),
  );
  for (const album of albums) {
    for (const [state, words] of GAPS) {
      const titles = album.tracks.filter((t) => t.lyrics?.state === state).map((t) => t.after.title);
      if (titles.length) album.warnings.push(`${words} ${titles.length === album.tracks.length ? "any track" : titles.join(", ")}`);
    }
  }
}
