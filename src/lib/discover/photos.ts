import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { imageType } from "@/lib/image-type";
import { buildArtistLinksUrl, fetchMusicBrainz, MusicBrainzError, USER_AGENT } from "@/lib/musicbrainz";
import { isStale, mbidOf } from "./crawl";
import type { State } from "./store";

const COMMONS_FILE = "https://commons.wikimedia.org/wiki/File:";
const COMMONS_DOWNLOAD = "https://commons.wikimedia.org/wiki/Special:FilePath/";
const WIKIDATA_ITEM = "https://www.wikidata.org/wiki/";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
/** Wikidata's "image" property. */
const IMAGE_PROPERTY = "P18";
/** One of the sizes Wikimedia keeps ready. A smaller original comes as it is. */
const PHOTO_WIDTH = 960;
const REQUEST_TIMEOUT_MS = 30_000;
/** MusicBrainz allows one request per second, and each artist takes one. */
const PAUSE_MS = 1100;
export const MAX_FAILURES_IN_A_ROW = 5;
/** MusicBrainz answers this when busy, even to a slow client. */
const BUSY = 503;
const BUSY_RETRIES = 4;

/** The names preamp looks for, by type. */
const PHOTO_NAMES: Record<string, string> = { "image/jpeg": "artist.jpg", "image/png": "artist.png" };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

export interface PhotoResult {
  saved: number;
  /** Artists whose lookup failed; they are tried again next run. */
  failed: { artist: string; error: string }[];
}

/** GET from Wikimedia; null when there is no such page. */
async function wikimedia(url: string): Promise<Response | null> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res;
}

interface ArtistLinks {
  relations?: { type: string; url?: { resource: string } }[];
}

interface Claims {
  claims?: Record<string, { mainsnak: { datavalue?: { value: string } } }[]>;
}

/** An artist's links, or null if MusicBrainz has no such artist. Waits longer after each busy answer. */
async function artistLinks(mbid: string, pauseMs: number): Promise<ArtistLinks | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await fetchMusicBrainz(buildArtistLinksUrl(mbid))) as ArtistLinks;
    } catch (e) {
      const status = e instanceof MusicBrainzError ? e.status : null;
      if (status === 404) return null;
      if (status !== BUSY || attempt > BUSY_RETRIES) throw e;
      await sleep(pauseMs * 2 ** attempt);
    }
  }
}

/** The URL-encoded name of an artist's picture on Wikimedia Commons, or null. */
async function commonsFile(mbid: string, pauseMs: number): Promise<string | null> {
  const artist = await artistLinks(mbid, pauseMs);
  const link = (type: string, prefix: string) =>
    artist?.relations
      ?.find((r) => r.type === type && r.url?.resource.startsWith(prefix))
      ?.url?.resource.slice(prefix.length);

  const file = link("image", COMMONS_FILE);
  if (file) return file;
  const entity = link("wikidata", WIKIDATA_ITEM);
  if (!entity) return null;

  const q = new URLSearchParams({ action: "wbgetclaims", entity, property: IMAGE_PROPERTY, format: "json" });
  const body = (await (await wikimedia(`${WIKIDATA_API}?${q}`))?.json()) as Claims | undefined;
  const name = body?.claims?.[IMAGE_PROPERTY]?.[0]?.mainsnak.datavalue?.value;
  return name ? encodeURIComponent(name) : null;
}

/** An artist's picture and the name to save it under, or null when there is none preamp can use. */
async function download(mbid: string, pauseMs: number): Promise<{ name: string; data: Buffer } | null> {
  const file = await commonsFile(mbid, pauseMs);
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
 * at once. A picture the user put there is never touched. A failed request is recorded and the run
 * carries on, unless several fail in a row; file errors propagate.
 */
export async function fetchPhotos(
  root: string,
  state: State,
  save: () => Promise<void>,
  { now = Date.now(), pauseMs = PAUSE_MS } = {},
): Promise<PhotoResult> {
  const result: PhotoResult = { saved: 0, failed: [] };
  let failuresInARow = 0;

  for (const artist of state.library) {
    const mbid = mbidOf(state, artist);
    const known = state.photos[artist];
    if (!mbid || (known?.mbid === mbid && (known.hash || !isStale(known.at, now)))) continue;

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
      photo = await download(mbid, pauseMs);
      failuresInARow = 0;
    } catch (e) {
      result.failed.push({ artist, error: e instanceof Error ? e.message : String(e) });
      if (++failuresInARow === MAX_FAILURES_IN_A_ROW) break;
      continue;
    } finally {
      await sleep(pauseMs);
    }

    if (photo) {
      await writePhoto(dir, photo.name, photo.data);
      result.saved++;
    }
    if (current && current !== photo?.name) await fs.rm(path.join(dir, current));
    state.photos[artist] = { mbid, at: now, hash: photo && sha256(photo.data) };
    await save();
  }
  return result;
}
