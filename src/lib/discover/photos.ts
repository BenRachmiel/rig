import fs from "node:fs/promises";
import { MB_PAUSE_MS } from "@/lib/musicbrainz";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { imageType } from "@/lib/image-type";
import { wikimedia, wikimediaQuery, WIKIDATA_API, WIKIDATA_ITEM } from "@/lib/wikimedia";
import { linkedPage, relationsOf } from "./relations";
import { isStale, mbidOf } from "./crawl";
import type { State } from "./store";
import type { RunMode } from "@/types/api";

const COMMONS_FILE = "https://commons.wikimedia.org/wiki/File:";
const COMMONS_DOWNLOAD = "https://commons.wikimedia.org/wiki/Special:FilePath/";
/** Wikidata's "image" property. */
const IMAGE_PROPERTY = "P18";
/** One of the sizes Wikimedia keeps ready. A smaller original comes as it is. */
const PHOTO_WIDTH = 960;
/** MusicBrainz allows one request per second, and each artist takes one. */
export const MAX_FAILURES_IN_A_ROW = 5;

/** The names preamp looks for, by type. */
const PHOTO_NAMES: Record<string, string> = { "image/jpeg": "artist.jpg", "image/png": "artist.png" };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

export interface PhotoResult {
  saved: number;
  /** Artists whose lookup failed; they are tried again next run. */
  failed: { artist: string; error: string }[];
}

interface PhotoOptions {
  now?: number;
  pauseMs?: number;
  mode?: RunMode;
  /** Whose; everyone Discover knows of when left out. */
  artists?: string[];
  progress?: (done: number, total: number) => void;
  onSaved?: () => void;
}

interface Claims {
  claims?: Record<string, { mainsnak: { datavalue?: { value: string } } }[]>;
}

/** The URL-encoded name of an artist's picture on Wikimedia Commons, or null. */
async function commonsFile(state: State, mbid: string, pauseMs: number, now: number, maxAge?: number): Promise<string | null> {
  // Nobody is waiting on a picture, so it goes behind those who are
  const relations = (await relationsOf(state, "artist", mbid, { pauseMs, now, maxAge, order: 0 })) ?? [];
  const file = linkedPage(relations, "image", COMMONS_FILE);
  if (file) return file;
  const entity = linkedPage(relations, "wikidata", WIKIDATA_ITEM);
  if (!entity) return null;

  const body = await wikimediaQuery<Claims>(WIKIDATA_API, { action: "wbgetclaims", entity, property: IMAGE_PROPERTY });
  const name = body.claims?.[IMAGE_PROPERTY]?.[0]?.mainsnak.datavalue?.value;
  return name ? encodeURIComponent(name) : null;
}

/** An artist's picture and the name to save it under, or null when there is none preamp can use. */
async function download(state: State, mbid: string, pauseMs: number, now: number, maxAge?: number): Promise<{ name: string; data: Buffer } | null> {
  const file = await commonsFile(state, mbid, pauseMs, now, maxAge);
  const res = file && (await wikimedia(`${COMMONS_DOWNLOAD}${file}?width=${PHOTO_WIDTH}`));
  if (!res) return null;
  const data = Buffer.from(await res.arrayBuffer());
  const name = PHOTO_NAMES[imageType(data) ?? ""];
  return name ? { name, data } : null;
}

/** Renamed into place, so a failed write cannot leave half a picture. */
async function writePhoto(dir: string, name: string, data: Buffer): Promise<void> {
  const tmp = path.join(dir, `.rig-artist-${randomBytes(8).toString("hex")}.tmp`);
  try {
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, path.join(dir, name));
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}

/**
 * Save a picture in the folder of each matched artist that has none. Every answer is kept in
 * `state`, so an artist is looked up once; a miss is tried again when stale, and a corrected match
 * at once. `mode` "gaps" tries every miss again, and "all" every artist. A picture the user put there is never touched. A failed request is recorded and the run
 * carries on, unless several fail in a row; file errors propagate.
 */
export async function fetchPhotos(
  root: string,
  state: State,
  save: () => Promise<void>,
  { now = Date.now(), pauseMs = MB_PAUSE_MS, mode = "update", artists = state.library, progress, onSaved }: PhotoOptions = {},
): Promise<PhotoResult> {
  const result: PhotoResult = { saved: 0, failed: [] };
  let failuresInARow = 0;

  for (const [i, artist] of artists.entries()) {
    progress?.(i, artists.length);
    const mbid = mbidOf(state, artist);
    const known = state.photos[artist];
    const answered = known?.mbid === mbid && (known.hash || (mode === "update" && !isStale(known.at, now)));
    if (!mbid || (mode !== "all" && answered)) continue;

    const dir = path.join(/*turbopackIgnore: true*/ root, artist);
    const files = await fs.readdir(dir).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      throw e;
    });
    // Renamed or removed since the library was read
    if (!files) continue;
    const current = files.find((f) => Object.values(PHOTO_NAMES).includes(f.toLowerCase()));
    if (current && sha256(await fs.readFile(path.join(dir, current))) !== known?.hash) continue;

    let photo: Awaited<ReturnType<typeof download>>;
    try {
      // Asked to redo things, the links are not taken from before either
      photo = await download(state, mbid, pauseMs, now, mode === "update" ? undefined : 0);
      failuresInARow = 0;
    } catch (e) {
      result.failed.push({ artist, error: e instanceof Error ? e.message : String(e) });
      if (++failuresInARow === MAX_FAILURES_IN_A_ROW) break;
      continue;
    } finally {
      await sleep(pauseMs);
    }

    // Finding nothing the second time round is no reason to take away the picture of the same artist
    if (!photo && known?.mbid === mbid && known.hash) continue;
    if (photo) {
      await writePhoto(dir, photo.name, photo.data);
      result.saved++;
      onSaved?.();
    }
    if (current && current !== photo?.name) await fs.rm(path.join(dir, current));
    state.photos[artist] = { mbid, at: now, hash: photo && sha256(photo.data) };
    await save();
  }
  return result;
}
