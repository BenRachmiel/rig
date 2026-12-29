import path from "node:path";
import { DATA_DIR, LISTENBRAINZ_TOKEN, MUSIC_DIR } from "@/lib/env";
import { askForScan } from "@/lib/preamp-scan";
import { crawl, REFRESH_MS, type CrawlResult } from "./crawl";
import { topAlbums, type TopAlbum } from "./listenbrainz";
import { sampleLibrary } from "./library";
import { fetchPhotos, type PhotoResult } from "./photos";
import { importStateFile, loadState, saveState, type State } from "./store";
import { db } from "@/lib/db";
import { start, statusOf, type JobStatus, type User } from "@/lib/runners/registry";
import { ApiError } from "@/lib/api-error";

export interface RefreshStatus extends JobStatus<CrawlResult> {
  /** Photos follow each refresh as a job of their own: they take seconds per artist. */
  photos: JobStatus<PhotoResult>;
}

interface Service {
  /** The one in-memory copy of the state; every route and the crawl share it. */
  state?: Promise<State>;
}

// Kept on globalThis so every route bundle sees the same instance.
const g = globalThis as typeof globalThis & { __discover?: Service };
const service = (): Service => (g.__discover ??= {});

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function getState(): Promise<State> {
  const s = service();
  s.state ??= (async () => {
    // Where it was kept before the database
    importStateFile(db(), path.join(DATA_DIR, "discover.json"));
    return loadState(db());
  })().catch((e) => {
    s.state = undefined;
    throw new ApiError(`Cannot read rig's database: ${messageOf(e)}`, 500, { cause: e });
  });
  return s.state;
}

export async function persist(): Promise<void> {
  saveState(db(), await getState());
}

export const refreshStatus = (): RefreshStatus => ({ ...statusOf<CrawlResult>("similar"), photos: statusOf<PhotoResult>("photos") });

/** Saves, unless the run was stopped: then this is where it ends. */
const persistFor = (signal: AbortSignal) => async () => {
  await persist();
  signal.throwIfAborted();
};

/** Fetch missing artist photos, then have preamp index them. Asked for during a run, they are looked for again after it. */
export const startPhotos = (user: User) =>
  start(
    "photos",
    user,
    async ({ signal, progress }) => {
      const result = await fetchPhotos(MUSIC_DIR, await getState(), persistFor(signal), { progress });
      if (result.saved) void askForScan(user);
      return result;
    },
    { queue: true },
  );

/** Start a refresh in the background, for `user`. "busy" when one is already running; throws without a token. */
export function startRefresh(user: User): "started" | "busy" {
  if (!LISTENBRAINZ_TOKEN) throw new Error("LISTENBRAINZ_TOKEN is not set");
  const token = LISTENBRAINZ_TOKEN;
  return start("similar", user, async ({ signal, progress }) => {
    const result = await crawl(await sampleLibrary(MUSIC_DIR), await getState(), token, persistFor(signal), Date.now(), progress);
    await persist();
    startPhotos(user);
    return result;
  });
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
