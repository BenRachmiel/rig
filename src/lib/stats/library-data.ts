import { readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";
import type { LibrarySong, PlayCounts } from "./query";

/** The most search3 gives at once. */
export const SONG_PAGE = 500;

/** Every song of the library; an empty search lists them all. */
export async function loadSongs(): Promise<LibrarySong[]> {
  const songs: LibrarySong[] = [];
  for (let offset = 0; ; offset += SONG_PAGE) {
    const params = new URLSearchParams({
      query: "", artistCount: "0", albumCount: "0", songCount: String(SONG_PAGE), songOffset: String(offset),
    });
    const data = await readJson<{ "subsonic-response": { status: string; error?: { message: string }; searchResult3?: { song?: LibrarySong[] } } }>(
      await trackRequest(fetch(`/api/reverb/search3?${params}`)),
    );
    const response = data["subsonic-response"];
    if (response.status !== "ok") throw new Error(response.error?.message ?? "preamp refused");
    const page = response.searchResult3?.song ?? [];
    songs.push(...page);
    if (page.length < SONG_PAGE) return songs;
  }
}

/** The instant a local calendar day begins, `later` days after it. */
function startOfDay(day: string, later = 0): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d + later).toISOString();
}

/** Plays per song between two days, both included; "" leaves that end open. */
export async function loadPlayCounts(from: string, to: string, user?: string): Promise<PlayCounts> {
  const params = new URLSearchParams({
    ...(from && { from: startOfDay(from) }),
    ...(to && { to: startOfDay(to, 1) }),
    ...(user && { user }),
  });
  const data = await readJson<{ counts: { songId: string; plays: number }[] }>(
    await trackRequest(fetch(`/api/preamp/playcounts?${params}`)),
  );
  return new Map(data.counts.map((c) => [c.songId, c.plays]));
}
