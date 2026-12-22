import { mbidOf } from "./crawl";
import { rank } from "./rank";
import type { State } from "./store";

export interface Recommendation {
  mbid: string;
  name: string;
  score: number;
  /** Library artists whose similar lists include this one. */
  because: string[];
}

export interface Recommendations {
  /** Distinct artists the ranking was seeded from. */
  seeds: number;
  /** Cluster members left out: no MBID yet, or no similar artists on record. */
  skipped: string[];
  items: Recommendation[];
}

/**
 * Artists to look at next, from one cluster or (cluster null) the whole library. Nothing the user
 * owns or has dismissed is returned. Null when the named cluster does not exist.
 */
export function recommend(state: State, cluster: string | null, limit: number): Recommendations | null {
  const members = cluster === null ? state.library : state.clusters[cluster];
  if (!members) return null;

  const bySeed = new Map<string, string[]>();
  const skipped: string[] = [];
  for (const artist of members) {
    const mbid = mbidOf(state, artist);
    if (!mbid || !state.graph[mbid]?.length) {
      skipped.push(artist);
      continue;
    }
    bySeed.set(mbid, [...(bySeed.get(mbid) ?? []), artist]);
  }

  const owned = new Set(state.library.map((a) => a.toLowerCase()));
  for (const artist of state.library) {
    const mbid = mbidOf(state, artist);
    if (mbid) owned.add(mbid);
  }
  const dismissed = new Set(state.dismissed);

  const items = rank(state.graph, [...bySeed.keys()], owned)
    .filter((c) => !dismissed.has(c.mbid))
    .slice(0, limit)
    .map((c) => ({
      mbid: c.mbid,
      name: c.name,
      score: c.score,
      because: c.seeds.flatMap((mbid) => bySeed.get(mbid)!),
    }));
  return { seeds: bySeed.size, skipped, items };
}
