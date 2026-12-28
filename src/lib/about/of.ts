/** The match and article behind a page, shared by everything on it that needs to know who is meant. */
import fs from "node:fs/promises";
import { findAlbum, findArtist } from "./artist";
import { cached } from "./cache";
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

export async function aboutOf(artist: string, album: string | null, { refresh = false } = {}) {
  const albums = await folders(artist);
  if (album && !albums.includes(album)) throw new ApiError("Not in the library", 404);

  const state = await getState();
  const answer = await cached(
    db(),
    // With who the artist is, so that a match made or corrected since asks again
    () => [artist, album ?? "", mbidOf(state, artist) ?? ""],
    (renewal) => failAs(502, () => (album ? findAlbum(artist, album, { renewal }) : findArtist(artist, albums, { renewal }))),
    { refresh },
  );
  return { ...answer, state, albums };
}
