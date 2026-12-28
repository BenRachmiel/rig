import { mbidOf } from "./crawl";
import type { State } from "./store";

export interface DismissedItem {
  mbid: string;
  name: string;
}

/** Dismissed artists by name, found in the similarity lists; an artist no longer listed shows its MBID. */
export function dismissedItems(state: State): DismissedItem[] {
  const names = new Map<string, string>();
  for (const list of Object.values(state.graph)) {
    for (const r of list) if (r.name && !names.has(r.artist_mbid)) names.set(r.artist_mbid, r.name);
  }
  return state.dismissed
    .map((mbid) => ({ mbid, name: names.get(mbid) ?? mbid }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Library artists with no MBID, so they take no part in recommendations. */
export function unmatchedArtists(state: State): string[] {
  return state.library.filter((artist) => !mbidOf(state, artist)).sort((a, b) => a.localeCompare(b));
}
