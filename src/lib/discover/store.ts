import fs from "node:fs/promises";
import path from "node:path";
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
  /** Artist MBID -> where MusicBrainz says to read about them. */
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

/** Load the state file; a missing file is a fresh start, anything else (corrupt JSON, I/O) throws. */
export async function loadState(file: string): Promise<State> {
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return emptyState();
    throw e;
  }
  return { ...emptyState(), ...JSON.parse(text) };
}

/** Write via a temp file and rename, so a crash never leaves a half-written state. */
export async function saveState(file: string, state: State): Promise<void> {
  const tmp = `${file}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Flushed before the rename, or a power cut can leave the new name on an empty file.
  const handle = await fs.open(tmp, "w");
  try {
    await handle.writeFile(JSON.stringify(state));
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(tmp, file);
}
