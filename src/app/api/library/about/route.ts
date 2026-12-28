import fs from "node:fs/promises";
import { NextRequest } from "next/server";
import { findAlbum, findArtist } from "@/lib/about/artist";
import { cached } from "@/lib/about/cache";
import { linksOf, type About } from "@/lib/about/lookup";
import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { getState } from "@/lib/discover/service";
import { libraryPath } from "@/lib/library-path";

/** The folders in a library folder. Only what is in the library is looked up. */
async function folders(relative: string): Promise<string[]> {
  const entries = await fs.readdir(libraryPath(relative), { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    throw e.code === "ENOENT" || e.code === "ENOTDIR" ? new ApiError("Not in the library", 404) : e;
  });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}

export const GET = route(async (request: NextRequest) => {
  const artist = request.nextUrl.searchParams.get("artist");
  const album = request.nextUrl.searchParams.get("album");
  if (!artist || artist.includes("/") || album?.includes("/")) throw badRequest("artist and album are folder names");

  const albums = await folders(artist);
  if (album && !albums.includes(album)) throw new ApiError("Not in the library", 404);

  const state = await getState();
  // A match set by hand in Discover replaces what was kept for the old one
  const override = album ? undefined : state.overrides[artist];
  const { found, ...answer } = await cached(
    db(),
    album ? [artist, album] : [artist, override ?? ""],
    (renewal) => failAs(502, () => (album ? findAlbum(artist, album) : findArtist(artist, albums, { renewal }))),
    { refresh: request.nextUrl.searchParams.has("refresh") },
  );
  const about: About | null = found && {
    article: found.article,
    links: linksOf(found.entity, found.mbid, state.links[found.mbid]?.relations ?? []),
  };
  return Response.json({ about, ...answer });
});
