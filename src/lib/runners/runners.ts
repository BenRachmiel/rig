/**
 * What rig fetches ahead of being asked. Each goes through the library and calls the lookups the pages
 * use, which answer from the database while they are fresh: a run stopped half way carries on where it was.
 */
import { folders, matchOf, readCredits, readTies } from "@/lib/about/of";
import { releasesNamed } from "@/lib/about/releases";
import { artistFolders } from "@/lib/discover/library";
import { startPhotos, startRefresh } from "@/lib/discover/service";
import { MUSIC_DIR, PREAMP_ADMIN_URL } from "@/lib/env";
import { startIndex } from "@/lib/search/service";
import { isKeptUp, start, statusOf, type JobStatus, type Run, type User } from "./registry";
import type { AlbumIssue } from "@/types/api";

/** A service that is down fails everything, so there is no use going on. */
const MAX_FAILURES_IN_A_ROW = 5;
/** An edit is often one of many. */
const SETTLE_MS = 60_000;
/** The most preamp gives at once. */
const ISSUES_PAGE = 200;
const LATER = { background: true };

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

const readArtists = async (run: Run) =>
  each(await artistFolders(MUSIC_DIR), run, async (artist) => {
    const { mbid, failure } = await matchOf(artist, null, LATER);
    if (mbid) await readTies(mbid, LATER);
    if (failure) throw failure;
  });

async function readAlbums(run: Run) {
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
      await matchOf(artist, null, LATER);
    }
    const { mbid, failure } = await matchOf(artist, album, LATER);
    if (mbid) await readCredits(mbid, LATER);
    if (failure) throw failure;
  });
}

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

async function readFixes(run: Run) {
  const albums = new Map<string, AlbumIssue>();
  for (const issue of ["albums_missing_art", "albums_no_year", "albums_no_genre"]) {
    for (const album of await albumsWith(issue, run)) albums.set(JSON.stringify([album.artist, album.name]), album);
  }
  return each([...albums.values()], run, async ({ artist, name }) => {
    await releasesNamed(artist, name, LATER);
  });
}

interface Runner {
  name: string;
  about: string;
  start: (user: User, options?: { queue: boolean }) => "started" | "busy";
  /** Run again after a change to the library, once an admin has run it. */
  follows?: true;
}

const RUNNERS: Record<string, Runner> = {
  artists: {
    name: "Artists",
    about: "Who each artist is on MusicBrainz, with their article, links, connections and discography.",
    start: (user, options) => start("artists", user, readArtists, options),
    follows: true,
  },
  albums: {
    name: "Albums",
    about: "Which release each album is, with its article and credits.",
    start: (user, options) => start("albums", user, readAlbums, options),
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
    start: (user) => start("fixes", user, readFixes),
  },
  search: {
    name: "Search index",
    about: "Tags and lyrics from new and changed files. Also runs by itself when someone searches.",
    start: startIndex,
  },
};

export interface RunnerStatus extends JobStatus {
  id: string;
  name: string;
  about: string;
}

export const runnerStatuses = (): RunnerStatus[] =>
  Object.entries(RUNNERS).map(([id, { name, about }]) => ({ id, name, about, ...statusOf(id) }));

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
