/** rig's own database: what it has learned about the library, and what users have made public. preamp's indexes the files themselves. */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "@/lib/env";

// Queues, playlists and resume points are to be kept by preamp's song ids, never by path or `track.id`.
// What is filed by folder name (overrides, clusters, photos) does not follow a rename.
/** Each entry upgrades the schema by one version. Never edit one that has shipped. */
const MIGRATIONS = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE library (folder TEXT, position INTEGER);
  CREATE TABLE artist (folder TEXT PRIMARY KEY, mbid TEXT, checked_at INTEGER);
  CREATE TABLE override (folder TEXT PRIMARY KEY, mbid TEXT);
  CREATE TABLE cluster (name TEXT PRIMARY KEY, position INTEGER);
  CREATE TABLE cluster_member (cluster TEXT, folder TEXT, position INTEGER);
  CREATE TABLE dismissed (mbid TEXT PRIMARY KEY, position INTEGER);
  CREATE TABLE similar_list (mbid TEXT PRIMARY KEY);
  CREATE TABLE similar (mbid TEXT, position INTEGER, other TEXT, name TEXT, score REAL);
  CREATE TABLE similar_fetch (mbid TEXT PRIMARY KEY, at INTEGER);
  CREATE TABLE top_album_fetch (artist_mbid TEXT PRIMARY KEY, at INTEGER);
  CREATE TABLE top_album (artist_mbid TEXT, position INTEGER, mbid TEXT, name TEXT, year TEXT, listens INTEGER);
  CREATE TABLE photo (folder TEXT PRIMARY KEY, mbid TEXT, at INTEGER, hash TEXT);
  CREATE TABLE link_fetch (mbid TEXT PRIMARY KEY, at INTEGER);
  CREATE TABLE link (mbid TEXT, position INTEGER, type TEXT, url TEXT);
  CREATE TABLE about (key TEXT PRIMARY KEY, at INTEGER, found TEXT);
  CREATE INDEX library_folder ON library (folder);
  CREATE INDEX cluster_member_cluster ON cluster_member (cluster);
  CREATE INDEX similar_mbid ON similar (mbid);
  CREATE INDEX similar_other ON similar (other);
  CREATE INDEX top_album_artist ON top_album (artist_mbid);
  CREATE INDEX link_mbid ON link (mbid);
  `,
  `
  CREATE TABLE track (id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, mtime REAL, size INTEGER);
  CREATE VIRTUAL TABLE track_text USING fts5(
    title, artist, album, albumartist, genre, year, lyrics, tokenize = 'unicode61 remove_diacritics 2'
  );
  `,
  // Who made what and who is tied to whom, as rows so that they can be asked across
  `
  CREATE TABLE person (mbid TEXT PRIMARY KEY, name TEXT NOT NULL);
  CREATE TABLE album_match (artist TEXT, album TEXT, release_group TEXT NOT NULL, PRIMARY KEY (artist, album));
  CREATE TABLE credit (release_group TEXT, position INTEGER, person TEXT, role TEXT);
  CREATE TABLE tie (artist_mbid TEXT, position INTEGER, person TEXT, why TEXT);
  CREATE TABLE discography (artist_mbid TEXT, position INTEGER, release_group TEXT, title TEXT, year TEXT);
  CREATE INDEX credit_release ON credit (release_group);
  CREATE INDEX credit_person ON credit (person);
  CREATE INDEX tie_artist ON tie (artist_mbid);
  CREATE INDEX tie_person ON tie (person);
  CREATE INDEX discography_artist ON discography (artist_mbid);
  `,
  // What a user has chosen to make public, as it was when they did. `user_id` is preamp's.
  `
  CREATE TABLE public_stats (
    subject TEXT PRIMARY KEY, user_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL, as_of TEXT NOT NULL, snapshot TEXT NOT NULL
  );
  CREATE TABLE public_image (
    token TEXT NOT NULL REFERENCES public_stats (token) ON DELETE CASCADE,
    name TEXT NOT NULL, type TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (token, name)
  );
  `,
  // A credits lookup now holds the release's edition. Older ones are due again, and serve until renewed
  `UPDATE about SET at = 0, found = 'null' WHERE key LIKE '["credits",%'`,
  // A search for releases that found none used to be kept as an empty list, not as the miss it is
  `UPDATE about SET found = 'null' WHERE key LIKE '["releases/%' AND found = '[]'`,
];

// Kept on globalThis so every route bundle shares one connection
const g = globalThis as typeof globalThis & { __db?: DatabaseSync };

export function db(): DatabaseSync {
  if (g.__db) return g.__db;
  mkdirSync(DATA_DIR, { recursive: true });
  const opened = new DatabaseSync(path.join(DATA_DIR, "rig.db"));
  opened.exec("PRAGMA journal_mode = WAL");
  migrate(opened);
  return (g.__db = opened);
}

export function closeDb() {
  g.__db?.close();
  delete g.__db;
}

/** All of `work` or none of it. A transaction inside another is part of it. */
export function transaction<T>(database: DatabaseSync, work: () => T): T {
  if (database.isTransaction) return work();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    database.exec("COMMIT");
    return result;
  } catch (e) {
    database.exec("ROLLBACK");
    throw e;
  }
}

function migrate(database: DatabaseSync) {
  const { user_version } = database.prepare("PRAGMA user_version").get() as { user_version: number };
  MIGRATIONS.slice(user_version).forEach((sql, i) =>
    transaction(database, () => {
      database.exec(sql);
      database.exec(`PRAGMA user_version = ${user_version + i + 1}`);
    }),
  );
}
