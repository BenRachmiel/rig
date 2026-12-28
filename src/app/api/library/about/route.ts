import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import { cached } from "@/lib/about/cache";
import { aboutAlbum, aboutArtist } from "@/lib/about/lookup";
import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { mbidOf } from "@/lib/discover/crawl";
import { getState } from "@/lib/discover/service";
import { DATA_DIR } from "@/lib/env";
import { libraryPath } from "@/lib/library-path";

const CACHE_DIR = path.join(DATA_DIR, "about");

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

  // Discover's match, which may have been set by hand
  const mbid = album ? null : mbidOf(await getState(), artist);
  const about = await cached(CACHE_DIR, album ? [artist, album] : [artist, mbid ?? ""], () =>
    failAs(502, () => (album ? aboutAlbum(artist, album) : aboutArtist({ artist, albums, mbid }))),
  );
  return Response.json({ about });
});
