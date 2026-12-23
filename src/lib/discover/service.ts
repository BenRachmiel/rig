import path from "node:path";
import { DATA_DIR, LISTENBRAINZ_TOKEN, MUSIC_DIR } from "@/lib/env";
import { crawl, REFRESH_MS, type CrawlResult } from "./crawl";
import { topAlbums, type TopAlbum } from "./listenbrainz";
import { sampleLibrary } from "./library";
import { loadState, saveState, type State } from "./store";
import { StateError } from "./state-error";

const STATE_FILE = path.join(DATA_DIR, "discover.json");

export interface RefreshStatus {
  running: boolean;
  /** Last finished refresh: its result, or the error that stopped it. */
  result: CrawlResult | null;
  error: string | null;
}

interface Service {
  /** The one in-memory copy of the state; every route and the crawl share it. */
  state?: Promise<State>;
  /** Saves run one at a time: they share a temp file. */
  writes: Promise<unknown>;
  status: RefreshStatus;
}

// Kept on globalThis so every route bundle sees the same instance.
const g = globalThis as typeof globalThis & { __discover?: Service };
const service = (): Service =>
  (g.__discover ??= { writes: Promise.resolve(), status: { running: false, result: null, error: null } });

export function getState(): Promise<State> {
  const s = service();
  s.state ??= loadState(STATE_FILE).catch((e) => {
    s.state = undefined;
    throw new StateError(STATE_FILE, e);
  });
  return s.state;
}

export function persist(): Promise<void> {
  const s = service();
  const write = s.writes.then(async () => saveState(STATE_FILE, await getState()));
  s.writes = write.catch(() => {});
  return write;
}

export const refreshStatus = (): RefreshStatus => service().status;

/** Start a refresh in the background. "busy" when one is already running; throws without a token. */
export function startRefresh(): "started" | "busy" {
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
    (result) => (s.status = { running: false, result, error: null }),
    (e) => (s.status = { running: false, result: null, error: e instanceof Error ? e.message : String(e) }),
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
