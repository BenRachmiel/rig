import fs from "node:fs";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { transaction } from "@/lib/db";
import type { TopAlbum } from "./listenbrainz";
import type { Graph } from "./rank";

export interface Resolved {
  /** null records a miss, so it is not looked up again until it goes stale. */
  mbid: string | null;
  at: number;
}

export interface Photo {
  /** The artist it was looked up for; a corrected match makes it out of date. */
  mbid: string;
  at: number;
  /** SHA-256 of the file as saved, which tells it from one the user put there. null records a miss. */
  hash: string | null;
}

export interface State {
  /** Artist folders found in the library at the last refresh. */
  library: string[];
  /** Named sets of library artists to take recommendations from. */
  clusters: Record<string, string[]>;
  /** MBIDs the user has said no to. */
  dismissed: string[];
  /** Library artist folder name -> resolution. */
  artists: Record<string, Resolved>;
  /** Hand-set MBIDs for artists the lookup cannot find; they win over `artists`. */
  overrides: Record<string, string>;
  /** Artist MBID -> its similar artists. */
  graph: Graph;
  /** Artist MBID -> when its list was fetched (ms). */
  fetched: Record<string, number>;
  /** Artist MBID -> its top albums, fetched when someone opens that artist. */
  albums: Record<string, { at: number; items: TopAlbum[] }>;
  /** Library artist folder name -> its picture. */
  photos: Record<string, Photo>;
  /** Artist or release group MBID -> where MusicBrainz says to read about it. */
  links: Record<string, { at: number; relations: Relation[] }>;
}

/** A MusicBrainz link from an entry to another site. */
export interface Relation {
  type: string;
  url?: { resource: string };
}

export const emptyState = (): State => ({
  library: [],
  clusters: {},
  dismissed: [],
  artists: {},
  overrides: {},
  graph: {},
  fetched: {},
  albums: {},
  photos: {},
  links: {},
});

type Row = SQLInputValue[];
/** Each group's name and its rows, as JSON to compare by. */
type Groups = Iterable<[string, string]>;

interface Table {
  name: string;
  /** The first names the group a row belongs to; a group is replaced as a whole. */
  columns: string[];
  rows: (state: State) => Groups;
}

const listed = (names: string[], row: (name: string, i: number) => Row): Groups =>
  names.map((name, i) => [name, JSON.stringify([row(name, i)])]);

/**
 * The groups of a record. Values are replaced and never changed in place, so each is written out
 * once: a save comes after every lookup, and most of what is held is as it was. The key is written
 * out with it, so no value may be under two.
 */
function each<T>(of: (state: State) => Record<string, T>, rows: (value: T, key: string) => Row[]) {
  const written = new WeakMap<object, string>();
  return (state: State): Groups =>
    Object.entries(of(state)).map(([key, value]) => {
      const known = typeof value === "object" && value ? written.get(value) : undefined;
      const json = known ?? JSON.stringify(rows(value, key));
      if (typeof value === "object" && value) written.set(value, json);
      return [key, json];
    });
}

const TABLES: Table[] = [
  { name: "library", columns: ["folder", "position"], rows: (s) => listed(s.library, (f, i) => [f, i]) },
  { name: "artist", columns: ["folder", "mbid", "checked_at"], rows: each((s) => s.artists, (a, f) => [[f, a.mbid, a.at]]) },
  { name: "override", columns: ["folder", "mbid"], rows: each((s) => s.overrides, (mbid, f) => [[f, mbid]]) },
  { name: "cluster", columns: ["name", "position"], rows: (s) => listed(Object.keys(s.clusters), (n, i) => [n, i]) },
  { name: "cluster_member", columns: ["cluster", "folder", "position"], rows: each((s) => s.clusters, (m, n) => m.map((f, i) => [n, f, i])) },
  { name: "dismissed", columns: ["mbid", "position"], rows: (s) => listed(s.dismissed, (m, i) => [m, i]) },
  { name: "similar_list", columns: ["mbid"], rows: each((s) => s.graph, (_, m) => [[m]]) },
  {
    name: "similar",
    columns: ["mbid", "position", "other", "name", "score"],
    rows: each((s) => s.graph, (list, m) => list.map((r, i) => [m, i, r.artist_mbid, r.name, r.score])),
  },
  { name: "similar_fetch", columns: ["mbid", "at"], rows: each((s) => s.fetched, (at, m) => [[m, at]]) },
  { name: "top_album_fetch", columns: ["artist_mbid", "at"], rows: each((s) => s.albums, (a, m) => [[m, a.at]]) },
  {
    name: "top_album",
    columns: ["artist_mbid", "position", "mbid", "name", "year", "listens"],
    rows: each((s) => s.albums, (a, m) => a.items.map((r, i) => [m, i, r.mbid, r.name, r.year, r.listens])),
  },
  { name: "photo", columns: ["folder", "mbid", "at", "hash"], rows: each((s) => s.photos, (p, f) => [[f, p.mbid, p.at, p.hash]]) },
  { name: "link_fetch", columns: ["mbid", "at"], rows: each((s) => s.links, (l, m) => [[m, l.at]]) },
  {
    name: "link",
    columns: ["mbid", "position", "type", "url"],
    rows: each((s) => s.links, (l, m) => l.relations.map((r, i) => [m, i, r.type, r.url?.resource ?? null])),
  },
];

/** What each connection holds, group by group, so that a save writes only what changed. */
const saved = new WeakMap<DatabaseSync, Map<string, string>[]>();

const snapshot = (state: State) =>
  TABLES.map((t) => new Map(t.rows(state)));

export function loadState(database: DatabaseSync): State {
  const state = emptyState();
  // Stored in the order the rows were meant to be read back
  const all = <T>(sql: string) => database.prepare(sql).all() as T[];

  state.library = all<{ folder: string }>("SELECT folder FROM library ORDER BY position").map((r) => r.folder);
  for (const r of all<{ folder: string; mbid: string | null; checked_at: number }>("SELECT * FROM artist")) {
    state.artists[r.folder] = { mbid: r.mbid, at: r.checked_at };
  }
  for (const r of all<{ folder: string; mbid: string }>("SELECT * FROM override")) state.overrides[r.folder] = r.mbid;
  for (const r of all<{ name: string }>("SELECT name FROM cluster ORDER BY position")) state.clusters[r.name] = [];
  for (const r of all<{ cluster: string; folder: string }>("SELECT * FROM cluster_member ORDER BY position")) {
    state.clusters[r.cluster].push(r.folder);
  }
  state.dismissed = all<{ mbid: string }>("SELECT mbid FROM dismissed ORDER BY position").map((r) => r.mbid);
  for (const r of all<{ mbid: string }>("SELECT mbid FROM similar_list")) state.graph[r.mbid] = [];
  for (const r of all<{ mbid: string; other: string; name: string | null; score: number }>(
    "SELECT * FROM similar ORDER BY mbid, position",
  )) {
    state.graph[r.mbid].push({ artist_mbid: r.other, name: r.name, score: r.score });
  }
  for (const r of all<{ mbid: string; at: number }>("SELECT * FROM similar_fetch")) state.fetched[r.mbid] = r.at;
  for (const r of all<{ artist_mbid: string; at: number }>("SELECT * FROM top_album_fetch")) {
    state.albums[r.artist_mbid] = { at: r.at, items: [] };
  }
  for (const r of all<TopAlbum & { artist_mbid: string }>("SELECT * FROM top_album ORDER BY artist_mbid, position")) {
    state.albums[r.artist_mbid].items.push({ mbid: r.mbid, name: r.name, year: r.year, listens: r.listens });
  }
  for (const r of all<{ folder: string; mbid: string; at: number; hash: string | null }>("SELECT * FROM photo")) {
    state.photos[r.folder] = { mbid: r.mbid, at: r.at, hash: r.hash };
  }
  for (const r of all<{ mbid: string; at: number }>("SELECT * FROM link_fetch")) {
    state.links[r.mbid] = { at: r.at, relations: [] };
  }
  for (const r of all<{ mbid: string; type: string; url: string }>("SELECT * FROM link ORDER BY mbid, position")) {
    state.links[r.mbid].relations.push({ type: r.type, url: { resource: r.url } });
  }

  saved.set(database, snapshot(state));
  return state;
}

export function saveState(database: DatabaseSync, state: State): void {
  const before = saved.get(database);
  if (!before) throw new Error("load the state before saving it");
  const after = snapshot(state);
  transaction(database, () => {
    TABLES.forEach(({ name, columns }, i) => {
      const remove = database.prepare(`DELETE FROM ${name} WHERE ${columns[0]} = ?`);
      const insert = database.prepare(
        `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
      );
      for (const key of before[i].keys()) if (!after[i].has(key)) remove.run(key);
      for (const [key, rows] of after[i]) {
        if (before[i].get(key) === rows) continue;
        remove.run(key);
        for (const row of JSON.parse(rows) as Row[]) insert.run(...row);
      }
    });
  });
  saved.set(database, after);
}

/** Take over the state file rig used before the database, once. The file is left where it is. */
export function importStateFile(database: DatabaseSync, file: string): void {
  if (database.prepare("SELECT 1 FROM meta WHERE key = 'imported'").get()) return;
  let text: string | null = null;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  transaction(database, () => {
    if (text !== null) {
      loadState(database);
      saveState(database, { ...emptyState(), ...JSON.parse(text) });
    }
    database.prepare("INSERT INTO meta VALUES ('imported', ?)").run(new Date().toISOString());
  });
}
