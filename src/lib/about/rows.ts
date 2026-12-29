/** Credits, ties and releases as rows. The `about` table says how old they are. */
import type { DatabaseSync } from "node:sqlite";
import type { Connection, Release, Ties } from "./connections";
import type { Credit, Edition } from "./credits";
import { transaction } from "@/lib/db";

const personInto = (database: DatabaseSync) =>
  database.prepare("INSERT INTO person VALUES (?, ?) ON CONFLICT (mbid) DO UPDATE SET name = excluded.name");

export function saveCredits(database: DatabaseSync, releaseGroup: string, credits: Credit[]) {
  const person = personInto(database);
  const insert = database.prepare("INSERT INTO credit VALUES (?, ?, ?, ?)");
  transaction(database, () => {
    database.prepare("DELETE FROM credit WHERE release_group = ?").run(releaseGroup);
    let position = 0;
    for (const { mbid, name, roles } of credits) {
      person.run(mbid, name);
      for (const role of roles) insert.run(releaseGroup, position++, mbid, role);
    }
  });
}

export function creditsFor(database: DatabaseSync, releaseGroup: string): Credit[] {
  const rows = database
    .prepare("SELECT p.mbid, p.name, c.role FROM credit c JOIN person p ON p.mbid = c.person WHERE c.release_group = ? ORDER BY c.position")
    .all(releaseGroup) as { mbid: string; name: string; role: string }[];
  const people = new Map<string, Credit>();
  for (const { mbid, name, role } of rows) {
    const credit = people.get(mbid) ?? { mbid, name, roles: [] };
    people.set(mbid, credit);
    credit.roles.push(role);
  }
  return [...people.values()];
}

export function saveEdition(database: DatabaseSync, releaseGroup: string, edition: Edition) {
  database.prepare("INSERT OR REPLACE INTO edition VALUES (?, ?)").run(releaseGroup, JSON.stringify(edition));
}

export function editionFor(database: DatabaseSync, releaseGroup: string): Edition | null {
  const row = database.prepare("SELECT found FROM edition WHERE release_group = ?").get(releaseGroup) as { found: string } | undefined;
  return row ? JSON.parse(row.found) : null;
}

/** Which release an album folder is, or that it is none known. */
export function saveMatch(database: DatabaseSync, artist: string, album: string, releaseGroup: string | null) {
  const known = database.prepare("SELECT release_group FROM album_match WHERE artist = ? AND album = ?").get(artist, album) as { release_group: string } | undefined;
  // Every write waits on the disk, and this is said of an album each time it is looked at
  if ((known?.release_group ?? null) === releaseGroup) return;
  if (releaseGroup) database.prepare("INSERT OR REPLACE INTO album_match VALUES (?, ?, ?)").run(artist, album, releaseGroup);
  else database.prepare("DELETE FROM album_match WHERE artist = ? AND album = ?").run(artist, album);
}

export function saveTies(database: DatabaseSync, artist: string, { connections, releases }: Ties) {
  const person = personInto(database);
  const tie = database.prepare("INSERT INTO tie VALUES (?, ?, ?, ?)");
  const release = database.prepare("INSERT INTO discography VALUES (?, ?, ?, ?, ?)");
  transaction(database, () => {
    database.prepare("DELETE FROM tie WHERE artist_mbid = ?").run(artist);
    database.prepare("DELETE FROM discography WHERE artist_mbid = ?").run(artist);
    connections.forEach(({ mbid, name, why }, i) => {
      person.run(mbid, name);
      tie.run(artist, i, mbid, why);
    });
    releases.forEach(({ mbid, title, year }, i) => release.run(artist, i, mbid, title, year));
  });
}

export function tiesFor(database: DatabaseSync, artist: string): Ties {
  // Copied, as SQLite's rows are not plain objects
  const all = <T extends object>(sql: string) => (database.prepare(sql).all(artist) as T[]).map((r) => ({ ...r }));
  return {
    connections: all<Connection>("SELECT p.mbid, p.name, t.why FROM tie t JOIN person p ON p.mbid = t.person WHERE t.artist_mbid = ? ORDER BY t.position"),
    releases: all<Release>("SELECT release_group AS mbid, title, year FROM discography WHERE artist_mbid = ? ORDER BY position"),
  };
}
