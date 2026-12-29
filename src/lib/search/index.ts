/**
 * rig's own index of what the files say, lyrics included. The files stay the truth: this is rebuilt
 * from them, only reading those that changed.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import { transaction } from "@/lib/db";
import { INSTRUMENTAL } from "@/lib/lyrics";
import { titleOf } from "@/lib/discover/library";
import { tagWithoutPictures } from "./tags";

export interface Hit {
  /** Relative to the library. */
  path: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: string;
  /** The words around a match in the lyrics, or null when something else matched. */
  lyric: string | null;
}

const LRC_STAMPS = /^(\s*\[[^\]]*\])+/gm;
const SNIPPET_WORDS = 12;
/** Files written to the database at once: a commit for each would wait on the disk each time. */
const BATCH = 200;
/** Column number of the lyrics in track_text. */
const LYRICS = 6;
/** How much a match in each column counts, in the order of the columns. */
const WEIGHTS = "10, 5, 5, 2, 1, 1, 1";
/** Put around a match by SQLite, to tell whether the lyrics have one. */
const MARK = String.fromCharCode(2);

/** Folders that could not be listed are added to `unread`; the library itself failing is an error. */
async function* audioFiles(root: string, skip: string, unread: string[], dir = ""): AsyncGenerator<string> {
  const entries = await fs.readdir(path.join(/*turbopackIgnore: true*/ root, dir), { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (!dir) throw e;
    // Renamed or removed during the walk: what was in it is gone from there
    if (e.code !== "ENOENT") {
      console.warn(`cannot list ${dir}:`, e);
      unread.push(dir + path.sep);
    }
    return [];
  });
  for (const entry of entries) {
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (path.join(/*turbopackIgnore: true*/ root, relative) !== skip) yield* audioFiles(root, skip, unread, relative);
    } else if (!entry.name.startsWith(".") && AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())) {
      yield relative;
    }
  }
}

/** The searchable columns of a file, in order. */
async function read(file: string, relative: string): Promise<string[]> {
  const mm = await import("music-metadata");
  const tag = await tagWithoutPictures(file);
  const { common } = tag ? await mm.parseBuffer(tag, { mimeType: "audio/mpeg" }) : await mm.parseFile(file, { skipCovers: true });
  const lyrics = (common.lyrics ?? [])
    .map((l) => l.text || l.syncText?.map((s) => s.text).join("\n") || "")
    .join("\n")
    .replace(LRC_STAMPS, "")
    .trim();
  // Folder names stand in for missing tags
  const [artist = "", album = ""] = relative.split(path.sep);
  return [
    common.title ?? titleOf(relative),
    common.artist ?? artist,
    common.album ?? album,
    common.albumartist ?? "",
    common.genre?.join(", ") ?? "",
    common.year ? String(common.year) : "",
    lyrics === INSTRUMENTAL ? "" : lyrics,
  ];
}

/** Bring the index up to date with the files under `root`, leaving out `skip`. What `onFile` throws ends it. */
export async function indexLibrary(database: DatabaseSync, root: string, skip: string, onFile = () => {}) {
  const known = new Map(
    (database.prepare("SELECT id, path, mtime, size FROM track").all() as { id: number; path: string; mtime: number; size: number }[]).map(
      (t) => [t.path, t],
    ),
  );
  const upsert = database.prepare(
    "INSERT INTO track (path, mtime, size) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET mtime = excluded.mtime, size = excluded.size RETURNING id",
  );
  const forget = database.prepare("DELETE FROM track_text WHERE rowid = ?");
  const remember = database.prepare(
    "INSERT INTO track_text (rowid, title, artist, album, albumartist, genre, year, lyrics) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );

  let batch: { relative: string; mtime: number; size: number; columns: string[] }[] = [];
  const write = () => {
    transaction(database, () => {
      for (const { relative, mtime, size, columns } of batch) {
        const { id } = upsert.get(relative, mtime, size) as { id: number };
        forget.run(id);
        remember.run(id, ...columns);
      }
    });
    batch = [];
  };

  const unread: string[] = [];
  for await (const relative of audioFiles(root, skip, unread)) {
    onFile();
    const file = path.join(/*turbopackIgnore: true*/ root, relative);
    const stat = await fs.stat(file).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      console.warn(`cannot look at ${relative}:`, e);
      return "unknown" as const;
    });
    if (!stat) continue;
    const before = known.get(relative);
    known.delete(relative);
    // What was known of it still stands
    if (stat === "unknown") continue;
    if (before && before.mtime === stat.mtimeMs && before.size === stat.size) continue;

    let mtime = stat.mtimeMs;
    let columns: string[];
    try {
      columns = await read(file, relative);
    } catch (e) {
      // One bad file must not stop the rest. It is findable by name, and read again next time
      console.warn(`cannot read the tags of ${relative}:`, e);
      const [artist = "", album = ""] = relative.split(path.sep);
      columns = [titleOf(relative), artist, album, "", "", "", ""];
      mtime = 0;
    }
    batch.push({ relative, mtime, size: stat.size, columns });
    if (batch.length >= BATCH) write();
  }
  write();

  // What was not seen is gone, unless its folder could not be looked into
  const gone = [...known.values()].filter((t) => !unread.some((dir) => t.path.startsWith(dir)));
  const remove = database.prepare("DELETE FROM track WHERE id = ?");
  transaction(database, () => {
    for (const { id } of gone) {
      forget.run(id);
      remove.run(id);
    }
    // A renamed or removed album takes its match with it
    if (!unread.length) {
      database
        // As a range, for the index on path. "0" is what comes after "/"
        .prepare(
          `DELETE FROM album_match WHERE NOT EXISTS (
             SELECT 1 FROM track WHERE path > artist || '/' || album || '/' AND path < artist || '/' || album || '0')`,
        )
        .run();
    }
  });
}

/** Every word of `text`, as the start of a word, in any of the columns. */
export function searchTracks(database: DatabaseSync, text: string, limit: number): Hit[] {
  const words = text.match(/[\p{L}\p{N}]+/gu);
  if (!words) return [];
  const rows = database
    .prepare(
      `SELECT t.path, x.title, x.artist, x.album, x.genre, x.year,
              snippet(track_text, ${LYRICS}, char(2), '', '…', ${SNIPPET_WORDS}) AS lyric
       FROM track_text x JOIN track t ON t.id = x.rowid
       WHERE track_text MATCH ? ORDER BY bm25(track_text, ${WEIGHTS}), t.path LIMIT ?`,
    )
    // Quoted, so nothing typed is taken as query syntax
    .all(words.map((w) => `"${w}"*`).join(" "), limit) as unknown as (Hit & { lyric: string })[];
  return rows.map((r) => ({ ...r, lyric: r.lyric.includes(MARK) ? r.lyric.replaceAll(MARK, "").replace(/\s+/g, " ") : null }));
}
