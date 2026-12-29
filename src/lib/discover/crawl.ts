import { ListenBrainzError, lookupArtist, similarArtists } from "./listenbrainz";
import type { ArtistSample } from "./library";
import type { State } from "./store";
import type { RunMode } from "@/types/api";

/** How long a resolution or similar-artist list is trusted before it is fetched again. */
export const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

export const isStale = (at: number | undefined, now: number) => at === undefined || now - at > REFRESH_MS;

export interface CrawlResult {
  /** Artists looked up this run. */
  resolved: number;
  /** Similar-artist lists fetched this run. */
  fetched: number;
  /** Artists with no MBID: a miss, or a folder with no audio to look up by. */
  unresolved: string[];
  /** Artists whose request ListenBrainz rejected; they are tried again next run. */
  failed: { artist: string; error: string }[];
}

/** A rejection of this one request. A refused token (401, 403) would fail every artist, so it is not one. */
const isArtistError = (e: unknown): e is ListenBrainzError =>
  e instanceof ListenBrainzError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403;

/** An artist's MBID: a hand-set override, else the cached lookup. */
export function mbidOf(state: State, artist: string): string | null {
  return state.overrides[artist] ?? state.artists[artist]?.mbid ?? null;
}

/**
 * Bring `state` up to date: resolve artists that have no fresh answer, then fetch similar-artist
 * lists that are missing or stale. Mutates `state` and calls `save` after every network call, so a
 * dropped connection keeps what was done. A 4xx for one artist is recorded and the crawl carries
 * on; any other request error aborts it and propagates. `mode` says what to ask for again; a new
 * lookup that finds no one never forgets who an artist was found to be.
 */
export async function crawl(
  samples: ArtistSample[],
  state: State,
  token: string,
  save: (state: State) => Promise<void>,
  now = Date.now(),
  progress: (done: number, total: number) => void = () => {},
  mode: RunMode = "update",
): Promise<CrawlResult> {
  const wanted = (at: number | undefined, missing: boolean) =>
    mode === "all" || (mode === "gaps" ? missing : isStale(at, now));
  state.library = samples.map((s) => s.artist);
  let resolved = 0;
  const failed: CrawlResult["failed"] = [];
  const attempt = async <T>(artist: string, request: () => Promise<T>): Promise<{ value: T } | null> => {
    try {
      return { value: await request() };
    } catch (e) {
      if (!isArtistError(e)) throw e;
      failed.push({ artist, error: e.message });
      return null;
    }
  };

  // Each artist is looked up, then has their list fetched
  let step = 0;
  for (const { artist, title } of samples) {
    progress(step++, 2 * samples.length);
    const known = state.artists[artist];
    if (artist in state.overrides || !title || !wanted(known?.at, !known?.mbid)) continue;
    const match = await attempt(artist, () => lookupArtist(token, artist, title));
    if (!match) continue;
    state.artists[artist] = { mbid: match.value?.mbid ?? (mode === "update" ? null : (known?.mbid ?? null)), at: now };
    resolved++;
    await save(state);
  }

  let fetched = 0;
  const mbids = new Set(samples.map((s) => mbidOf(state, s.artist)).filter((m): m is string => !!m));
  for (const mbid of mbids) {
    progress(step++, samples.length + mbids.size);
    if (!wanted(state.fetched[mbid], !state.graph[mbid]?.length)) continue;
    const names = samples.filter((s) => mbidOf(state, s.artist) === mbid).map((s) => s.artist);
    const list = await attempt(names.join(", "), () => similarArtists(mbid));
    if (!list) continue;
    state.graph[mbid] = list.value;
    state.fetched[mbid] = now;
    fetched++;
    await save(state);
  }

  return {
    resolved,
    fetched,
    failed,
    unresolved: samples.filter((s) => !mbidOf(state, s.artist)).map((s) => s.artist),
  };
}
