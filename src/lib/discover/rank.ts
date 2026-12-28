export interface Similar {
  artist_mbid: string;
  /** null for some artists. */
  name: string | null;
  score: number;
}

/** Seed artist MBID -> its similar artists, as ListenBrainz returns them. */
export type Graph = Record<string, Similar[]>;

export interface Candidate {
  mbid: string;
  name: string;
  score: number;
  /** Seeds whose similar-artist list contains this candidate. */
  seeds: string[];
}

/**
 * Rank artists the user does not own by how strongly the seeds point at them.
 * Each edge is weighted by its score relative to the seed's best match, then by the
 * candidate's IDF over the whole graph, so hubs that appear in nearly every list
 * (Radiohead, Queen) fall away. `owned` holds MBIDs and lowercased names.
 * Seeds missing from the graph, or with no similar artists, are skipped.
 */
export function rank(graph: Graph, seeds: string[], owned: ReadonlySet<string>): Candidate[] {
  const lists = Object.values(graph).filter((l) => l.length > 0);
  const df = new Map<string, number>();
  for (const list of lists) {
    for (const r of list) df.set(r.artist_mbid, (df.get(r.artist_mbid) ?? 0) + 1);
  }

  const found = new Map<string, Candidate>();
  for (const seed of seeds) {
    const rows = graph[seed];
    if (!rows?.length) continue;
    const top = Math.max(...rows.map((r) => r.score));
    if (top <= 0) continue;
    for (const r of rows) {
      // A nameless artist is nothing we can show
      if (!r.name || owned.has(r.artist_mbid) || owned.has(r.name.toLowerCase())) continue;
      const c = found.get(r.artist_mbid) ?? { mbid: r.artist_mbid, name: r.name, score: 0, seeds: [] };
      c.score += (r.score / top) * Math.log(lists.length / df.get(r.artist_mbid)!);
      c.seeds.push(seed);
      found.set(r.artist_mbid, c);
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}
