import path from "node:path";
import { DATA_DIR, LISTENBRAINZ_TOKEN, MUSIC_DIR } from "@/lib/env";
import { triggerRescan } from "@/lib/server-helpers";
import { crawl, REFRESH_MS, type CrawlResult } from "./crawl";
import { topAlbums, type TopAlbum } from "./listenbrainz";
import { sampleLibrary } from "./library";
import { fetchPhotos, type PhotoResult } from "./photos";
import { loadState, saveState, type State } from "./store";
import { ApiError } from "@/lib/api-error";

const STATE_FILE = path.join(DATA_DIR, "discover.json");

interface JobStatus<T> {
  running: boolean;
  /** Last finished run: its result, or the error that stopped it. */
  result: T | null;
  error: string | null;
}

export interface RefreshStatus extends JobStatus<CrawlResult> {
  /** Photos follow each refresh as a job of their own: they take seconds per artist. */
  photos: JobStatus<PhotoResult>;
}

interface Service {
  /** The one in-memory copy of the state; every route and the crawl share it. */
  state?: Promise<State>;
  /** Saves run one at a time: they share a temp file. */
  writes: Promise<unknown>;
  status: JobStatus<CrawlResult>;
  photos: JobStatus<PhotoResult>;
  /** Photo runs, one at a time. */
  photoRuns: Promise<unknown>;
}

// Kept on globalThis so every route bundle sees the same instance.
const g = globalThis as typeof globalThis & { __discover?: Service };
const idle = { running: false, result: null, error: null };
const service = (): Service =>
  (g.__discover ??= { writes: Promise.resolve(), status: idle, photos: idle, photoRuns: Promise.resolve() });

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function getState(): Promise<State> {
  const s = service();
  s.state ??= loadState(STATE_FILE).catch((e) => {
    s.state = undefined;
    throw new ApiError(`Cannot read ${STATE_FILE}: ${messageOf(e)}`, 500, { cause: e });
  });
  return s.state;
}

export function persist(): Promise<void> {
  const s = service();
  const write = s.writes.then(async () => saveState(STATE_FILE, await getState()));
  s.writes = write.catch(() => {});
  return write;
}

export const refreshStatus = (): RefreshStatus => ({ ...service().status, photos: service().photos });

/** Fetch missing artist photos after any run in progress, then have preamp index them. */
function queuePhotos(user: Record<string, string>) {
  const s = service();
  s.photoRuns = s.photoRuns.then(async () => {
    s.photos = { running: true, result: null, error: null };
    try {
      const result = await fetchPhotos(MUSIC_DIR, await getState(), persist);
      if (result.saved) triggerRescan(user);
      s.photos = { running: false, result, error: null };
    } catch (e) {
      s.photos = { running: false, result: null, error: messageOf(e) };
    }
  });
}

/** Start a refresh in the background, for `user`. "busy" when one is already running; throws without a token. */
export function startRefresh(user: Record<string, string>): "started" | "busy" {
  const s = service();
  if (s.status.running) return "busy";
  if (!LISTENBRAINZ_TOKEN) throw new Error("LISTENBRAINZ_TOKEN is not set");
  const token = LISTENBRAINZ_TOKEN;

  s.status = { running: true, result: null, error: null };
  (async () => {
    const state = await getState();
    const result = await crawl(await sampleLibrary(MUSIC_DIR), state, token, persist);
    await persist();
    return result;
  })().then(
    (result) => {
      s.status = { running: false, result, error: null };
      queuePhotos(user);
    },
    (e) => (s.status = { running: false, result: null, error: messageOf(e) }),
  );
  return "started";
}

/** An artist's top albums, from the cache while it is fresh. */
export async function albumsFor(mbid: string): Promise<TopAlbum[]> {
  if (!LISTENBRAINZ_TOKEN) throw new Error("LISTENBRAINZ_TOKEN is not set");
  const state = await getState();
  const hit = state.albums[mbid];
  if (hit && Date.now() - hit.at <= REFRESH_MS) return hit.items;

  const items = await topAlbums(LISTENBRAINZ_TOKEN, mbid);
  state.albums[mbid] = { at: Date.now(), items };
  await persist();
  return items;
}
