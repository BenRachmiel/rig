import { lookupArtist, similarArtists } from "./listenbrainz";
import type { ArtistSample } from "./library";
import type { State } from "./store";

/** How long a resolution or similar-artist list is trusted before it is fetched again. */
export const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

const isStale = (at: number | undefined, now: number) => at === undefined || now - at > REFRESH_MS;

export interface CrawlResult {
  /** Artists looked up this run. */
  resolved: number;
  /** Similar-artist lists fetched this run. */
  fetched: number;
  /** Artists with no MBID: a miss, or a folder with no audio to look up by. */
  unresolved: string[];
}

/** An artist's MBID: a hand-set override, else the cached lookup. */
export function mbidOf(state: State, artist: string): string | null {
  return state.overrides[artist] ?? state.artists[artist]?.mbid ?? null;
}

/**
 * Bring `state` up to date: resolve artists that have no fresh answer, then fetch similar-artist
 * lists that are missing or stale. Mutates `state` and calls `save` after every network call, so a
 * dropped connection keeps what was done. Any request error aborts the crawl and propagates.
 */
export async function crawl(
  samples: ArtistSample[],
  state: State,
  token: string,
  save: (state: State) => Promise<void>,
  now = Date.now(),
): Promise<CrawlResult> {
  state.library = samples.map((s) => s.artist);
  let resolved = 0;
  for (const { artist, title } of samples) {
    if (artist in state.overrides || !title || !isStale(state.artists[artist]?.at, now)) continue;
    const match = await lookupArtist(token, artist, title);
    state.artists[artist] = { mbid: match?.mbid ?? null, at: now };
    resolved++;
    await save(state);
  }

  let fetched = 0;
  const mbids = new Set(samples.map((s) => mbidOf(state, s.artist)).filter((m): m is string => !!m));
  for (const mbid of mbids) {
    if (!isStale(state.fetched[mbid], now)) continue;
    state.graph[mbid] = await similarArtists(mbid);
    state.fetched[mbid] = now;
    fetched++;
    await save(state);
  }

  return {
    resolved,
    fetched,
    unresolved: samples.filter((s) => !mbidOf(state, s.artist)).map((s) => s.artist),
  };
}
