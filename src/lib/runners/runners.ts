/**
 * What rig fetches ahead of being asked. Each goes through the library and calls the lookups the pages
 * use, which answer from the database while they are fresh: a run stopped half way carries on where it was.
 */
import type { How } from "@/lib/about/cache";
import { folders, matchOf, readCredits, readTies } from "@/lib/about/of";
import { releasesMatched } from "@/lib/about/releases";
import { artistFolders } from "@/lib/discover/library";
import { startPhotos, startRefresh } from "@/lib/discover/service";
import { MUSIC_DIR, PREAMP_ADMIN_URL } from "@/lib/env";
import { startIndex } from "@/lib/search/service";
import { failuresOf } from "./failures";
import { idle, isKeptUp, start, statusOf, stop, STOPPED, type JobStatus, type Run, type User } from "./registry";
import type { AlbumIssue, RunMode } from "@/types/api";

/** A service that is down fails everything, so there is no use going on. */
const MAX_FAILURES_IN_A_ROW = 5;
/** An edit is often one of many. */
const SETTLE_MS = 60_000;
/** The most preamp gives at once. */
const ISSUES_PAGE = 200;
const STALE = "Could not refresh, so the old answer was kept";
/** How a lookup is made for a run of each kind: always behind anyone waiting on a page. */
const HOW: Record<RunMode, How> = {
  update: { background: true },
  gaps: { background: true, gaps: true },
  all: { background: true, refresh: true },
};

export interface Checked {
  checked: number;
  failed: number;
  firstError: string | null;
}

/** `work` on each item in turn. Those that fail are tried again next run. */
export async function each<T>(items: T[], { progress }: Run, work: (item: T) => Promise<void>): Promise<Checked> {
  const result: Checked = { checked: 0, failed: 0, firstError: null };
  let inARow = 0;
  for (const item of items) {
    progress(result.checked, items.length);
    try {
      await work(item);
      inARow = 0;
    } catch (e) {
      result.failed++;
      result.firstError ??= e instanceof Error ? e.message : String(e);
      if (++inARow === MAX_FAILURES_IN_A_ROW) throw e;
    }
    result.checked++;
  }
  return result;
}

/** A refresh that failed settles for the old answer, which a run must not pass off as done. */
function fresh<T extends { failed?: boolean }>(answer: T): T {
  if (answer.failed) throw new Error(STALE);
  return answer;
}

const readArtists = (how: How) => async (run: Run) =>
  each(await artistFolders(MUSIC_DIR), run, async (artist) => {
    const { mbid, failure } = fresh(await matchOf(artist, null, how));
    if (mbid) fresh(await readTies(mbid, how));
    if (failure) throw failure;
  });

const readAlbums = (how: How) => async (run: Run) => {
  const all: { artist: string; album: string }[] = [];
  for (const artist of await artistFolders(MUSIC_DIR)) {
    run.progress(0, 0);
    all.push(...(await folders(artist)).map((album) => ({ artist, album })));
  }
  let artistOf: string | undefined;
  return each(all, run, async ({ artist, album }) => {
    // First, as answers about an album are kept with who the artist is
    if (artist !== artistOf) {
      artistOf = artist;
      // Only what the album's answers are filed under: refreshing artists is the other runner's work
      await matchOf(artist, null, { ...how, refresh: false });
    }
    const { mbid, failure } = fresh(await matchOf(artist, album, how));
    if (mbid) fresh(await readCredits(mbid, how));
    if (failure) throw failure;
  });
};

async function albumsWith(issue: string, { user, signal }: Run): Promise<AlbumIssue[]> {
  const items: AlbumIssue[] = [];
  for (;;) {
    const query = new URLSearchParams({ type: issue, limit: String(ISSUES_PAGE), offset: String(items.length) });
    const res = await fetch(`${PREAMP_ADMIN_URL}/admin/issues?${query}`, { headers: user, signal });
    if (!res.ok) throw new Error(`preamp returned ${res.status}`);
    const page = (await res.json()) as { items: AlbumIssue[]; total: number };
    items.push(...page.items);
    if (!page.items.length || items.length >= page.total) return items;
  }
}

const readFixes = (how: How) => async (run: Run) => {
  const albums = new Map<string, AlbumIssue>();
  for (const issue of ["albums_missing_art", "albums_no_year", "albums_no_genre"]) {
    for (const album of await albumsWith(issue, run)) albums.set(JSON.stringify([album.artist, album.name]), album);
  }
  return each([...albums.values()], run, async ({ artist, name }) => {
    fresh(await releasesMatched(artist, name, how));
  });
};

interface Runner {
  name: string;
  about: string;
  /** `photos` false leaves out the photos that otherwise follow the similar artists. */
  start: (user: User, options?: { queue?: boolean; mode?: RunMode; photos?: boolean }) => "started" | "busy";
  /** Only ever takes what is new or changed, whatever the mode. */
  incremental?: true;
  /** Run again after a change to the library, once an admin has run it. */
  follows?: true;
}

/** A runner that looks things up, and so can be told how much to redo. */
const lookups =
  (id: string, read: (how: How) => (run: Run) => Promise<unknown>): Runner["start"] =>
  (user, options) =>
    start(id, user, read(HOW[options?.mode ?? "update"]), options);

/** What Run all goes through, each needing what those before it find out. */
const IN_ORDER = ["similar", "photos", "artists", "albums", "fixes", "search"];

/** Waits for a runner to be idle, or gives up as soon as the run waiting is stopped. */
async function idleUnless(id: string, signal: AbortSignal) {
  signal.throwIfAborted();
  let give!: () => void;
  const stopped = new Promise<void>((resolve) => signal.addEventListener("abort", (give = () => resolve()), { once: true }));
  await Promise.race([idle(id), stopped]);
  signal.removeEventListener("abort", give);
  signal.throwIfAborted();
}

/** Each runner in turn, waited for. One that cannot run or fails is noted, and the rest still do. */
const runAll = (mode?: RunMode) => async ({ user, signal, progress }: Run) => {
  const failed: { error: string }[] = [];
  for (const [i, id] of IN_ORDER.entries()) {
    progress(i, IN_ORDER.length);
    const { name, start: run } = RUNNERS[id];
    // Stopped by hand: whoever did that does not want the rest, which builds on it
    const unlessStopped = () => {
      if (statusOf(id).error === STOPPED) throw new Error(`${name} was stopped`);
    };
    // A run already under way may have been asked for less, so this one follows it
    if (statusOf(id).running) {
      await idleUnless(id, signal);
      unlessStopped();
    }
    try {
      run(user, { mode, photos: false });
    } catch (e) {
      failed.push({ error: `${name}: ${e instanceof Error ? e.message : String(e)}` });
      continue;
    }
    const halt = () => stop(id);
    signal.addEventListener("abort", halt, { once: true });
    try {
      await idleUnless(id, signal);
    } finally {
      signal.removeEventListener("abort", halt);
    }
    unlessStopped();
    const { error, result } = statusOf(id);
    const { count, why } = failuresOf(result);
    if (error) failed.push({ error: `${name}: ${error}` });
    else if (count) failed.push({ error: `${name}: ${count} failed: ${why}` });
  }
  return { failed };
};

const RUNNERS: Record<string, Runner> = {
  all: {
    name: "Run all",
    about: "Every runner below, one after another in the order they build on each other.",
    start: (user, options) => start("all", user, runAll(options?.mode), options),
  },
  artists: {
    name: "Artists",
    about: "Who each artist is on MusicBrainz, with their article, links, connections and discography.",
    start: lookups("artists", readArtists),
    follows: true,
  },
  albums: {
    name: "Albums",
    about: "Which release each album is, with its article and credits.",
    start: lookups("albums", readAlbums),
    follows: true,
  },
  similar: {
    name: "Similar artists",
    about: "Who sounds like whom, from ListenBrainz. For Discover and the artist pages.",
    start: startRefresh,
  },
  photos: {
    name: "Artist photos",
    about: "A picture for each matched artist without one, from Wikimedia. Saved in the artist's folder.",
    start: startPhotos,
  },
  fixes: {
    name: "Suggested fixes",
    about: "Years, genres and covers for the albums missing them. Nothing is changed until you accept it under Library.",
    start: lookups("fixes", readFixes),
  },
  search: {
    name: "Search index",
    about: "Tags and lyrics from new and changed files. Also runs by itself when someone searches.",
    start: startIndex,
    incremental: true,
  },
};

export interface RunnerStatus extends JobStatus {
  id: string;
  name: string;
  about: string;
  incremental?: true;
}

export const runnerStatuses = (): RunnerStatus[] =>
  Object.entries(RUNNERS).map(([id, { name, about, incremental }]) => ({ id, name, about, incremental, ...statusOf(id) }));

export const findRunner = (id: unknown): Runner | null =>
  typeof id === "string" && Object.hasOwn(RUNNERS, id) ? RUNNERS[id] : null;

let settling: ReturnType<typeof setTimeout> | undefined;

/** Has what is new looked up, a little after the last of the changes. */
export function libraryChanged() {
  clearTimeout(settling);
  settling = setTimeout(() => {
    for (const [id, runner] of Object.entries(RUNNERS)) {
      // Once more after a run under way, which may have passed the change by
      if (runner.follows && isKeptUp(id)) runner.start({}, { queue: true });
    }
  }, SETTLE_MS);
  settling.unref();
}
