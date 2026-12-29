/** The match and article behind a page, shared by everything on it that needs to know who is meant. */
import fs from "node:fs/promises";
import { ArticleError, findAlbum, findArtist } from "./artist";
import { cached } from "./cache";
import type { Found } from "./lookup";
import { saveCredits, saveMatch, saveTies } from "./rows";
import { tiesOf } from "./connections";
import { releaseOf, type Edition } from "./credits";
import { ApiError, failAs } from "@/lib/api-error";
import { db } from "@/lib/db";
import { mbidOf } from "@/lib/discover/crawl";
import { getState } from "@/lib/discover/service";
import { libraryPath } from "@/lib/library-path";

/** The folders in a library folder. Only what is in the library is looked up. */
export async function folders(relative: string): Promise<string[]> {
  const entries = await fs.readdir(libraryPath(relative), { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    throw e.code === "ENOENT" || e.code === "ENOTDIR" ? new ApiError("Not in the library", 404) : e;
  });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}

/** `artist` and `album` from a request's query, which must name folders. */
export function subject(query: URLSearchParams): { artist: string; album: string | null } {
  const artist = query.get("artist");
  const album = query.get("album");
  if (!artist || artist.includes("/") || album?.includes("/")) throw new ApiError("artist and album are folder names", 400);
  return { artist, album };
}

export interface How {
  /** Ask again, however fresh the answer. */
  refresh?: boolean;
  /** Nobody is waiting: behind those who are, but an old answer will not do. */
  background?: boolean;
  /** Leave every answer there is, however old, and ask again only after a miss. */
  gaps?: boolean;
}

/** Who a page is about, whether or not their article can be read just now; `failure` is why not. */
export async function matchOf(artist: string, album: string | null, how: How = {}) {
  try {
    const { found, state, albums, failed } = await aboutOf(artist, album, how);
    return { mbid: found?.mbid, state, albums, failed };
  } catch (e) {
    const cause = e instanceof Error ? e.cause : undefined;
    if (!(cause instanceof ArticleError)) throw e;
    if (album) saveMatch(db(), artist, album, cause.found.mbid);
    return { mbid: cause.found.mbid, state: await getState(), albums: await folders(artist), failure: cause };
  }
}

export async function aboutOf(artist: string, album: string | null, { refresh, background, gaps }: How = {}) {
  const albums = await folders(artist);
  if (album && !albums.includes(album)) throw new ApiError("Not in the library", 404);

  const state = await getState();
  // As of now: the match can be made or corrected while the lookup waits, and its answer is not about that one
  const who = mbidOf(state, artist) ?? "";
  const answer = await cached<Found>(
    db(),
    // With who the artist is, so that a match made or corrected since asks again
    (found) => [artist, album ?? "", (!album && found?.mbid) || who],
    (renewal) => failAs(502, () => (album ? findAlbum(artist, album, { renewal, background }) : findArtist(artist, albums, { renewal, background }))),
    { refresh, wait: background, gaps },
  );
  if (album) saveMatch(db(), artist, album, answer.found?.mbid ?? null);
  return { ...answer, state, albums };
}

const turnOf = (background?: boolean) => (background ? { order: 0 } : undefined);

/** Has the credits of a release in the database. The entry holds its edition, and says when both were read. */
export const readCredits = (mbid: string, { refresh, background, gaps }: How = {}) =>
  cached<Edition>(
    db(),
    () => ["credits", mbid],
    () =>
      failAs(502, async () => {
        const release = await releaseOf(mbid, turnOf(background));
        if (!release) return null;
        saveCredits(db(), mbid, release.credits);
        return release.edition;
      }),
    { refresh, wait: background, gaps },
  );

/** The same, for an artist's connections and releases. */
export const readTies = (mbid: string, { refresh, background, gaps }: How = {}) =>
  cached<boolean>(
    db(),
    () => ["connections", mbid],
    () =>
      failAs(502, async () => {
        saveTies(db(), mbid, await tiesOf(mbid, turnOf(background)));
        return true;
      }),
    { refresh, wait: background, gaps },
  );
