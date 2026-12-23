import { mbidOf } from "./crawl";
import type { State } from "./store";

/** Merging stops when the closest two groups are less similar than this (average linkage). */
export const MIN_LINKAGE = 0.13;
/** A group never grows past this, so one dominant scene cannot swallow the rest of the library. */
export const MAX_CLUSTER = 25;
export const MIN_CLUSTER = 3;
const NAME_MEMBERS = 3;

export interface Suggestion {
  name: string;
  /** Library artist folders, the most typical of the group first. */
  members: string[];
}

type Vec = Map<string, number>;

const dot = (a: Vec, b: Vec) => {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let sum = 0;
  for (const [k, w] of small) sum += w * (big.get(k) ?? 0);
  return sum;
};

export interface SuggestOptions {
  /** Merging stops below this similarity; lower finds looser groups. */
  minLinkage?: number;
  /** Library artists to leave out, such as ones already in a cluster. Their lists still count towards the IDF. */
  exclude?: ReadonlySet<string>;
}

/**
 * Group library artists whose similar-artist lists overlap. Each artist becomes a vector over the
 * artists ListenBrainz relates it to, weighted as in `rank` (relative score times IDF, so hubs
 * count for little), and groups merge by average cosine similarity until they stop resembling each
 * other. Artists with no MBID or no similarity data are left out. Deterministic.
 */
export function suggestClusters(state: State, { minLinkage = MIN_LINKAGE, exclude }: SuggestOptions = {}): Suggestion[] {
  const lists = Object.values(state.graph).filter((l) => l.length > 0);
  const df = new Map<string, number>();
  for (const list of lists) for (const r of list) df.set(r.artist_mbid, (df.get(r.artist_mbid) ?? 0) + 1);

  const names = state.library.filter((n) => !exclude?.has(n)).sort((a, b) => a.localeCompare(b));
  const artists: { name: string; vec: Vec }[] = [];
  for (const name of names) {
    const rows = state.graph[mbidOf(state, name) ?? ""];
    if (!rows?.length) continue;
    const top = Math.max(...rows.map((r) => r.score));
    if (top <= 0) continue;
    const vec: Vec = new Map();
    for (const r of rows) vec.set(r.artist_mbid, (r.score / top) * Math.log(lists.length / df.get(r.artist_mbid)!));
    const norm = Math.sqrt([...vec.values()].reduce((s, w) => s + w * w, 0)) || 1;
    for (const [k, w] of vec) vec.set(k, w / norm);
    artists.push({ name, vec });
  }

  const n = artists.length;
  const sim = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) sim[i][j] = sim[j][i] = dot(artists[i].vec, artists[j].vec);
  }

  // Average linkage, kept as sums of pairwise similarity between groups.
  let groups: number[][] = artists.map((_, i) => [i]);
  let sums = sim.map((row) => [...row]);
  for (;;) {
    let best = { value: -Infinity, i: -1, j: -1 };
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (groups[i].length + groups[j].length > MAX_CLUSTER) continue;
        const value = sums[i][j] / (groups[i].length * groups[j].length);
        if (value > best.value) best = { value, i, j };
      }
    }
    if (best.i < 0 || best.value < minLinkage) break;
    const { i, j } = best;
    groups[i] = [...groups[i], ...groups[j]];
    for (let k = 0; k < groups.length; k++) {
      if (k === i || k === j) continue;
      sums[i][k] = sums[k][i] = sums[i][k] + sums[j][k];
    }
    groups = groups.filter((_, k) => k !== j);
    sums = sums.filter((_, k) => k !== j).map((row) => row.filter((_, k) => k !== j));
  }

  return groups
    .filter((g) => g.length >= MIN_CLUSTER)
    .map((g) => {
      const typical = (i: number) => g.reduce((s, k) => s + (k === i ? 0 : sim[i][k]), 0) / (g.length - 1);
      const members = [...g].sort((a, b) => typical(b) - typical(a) || artists[a].name.localeCompare(artists[b].name));
      return { name: members.slice(0, NAME_MEMBERS).map((i) => artists[i].name).join(" · "), members: members.map((i) => artists[i].name) };
    })
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
}
