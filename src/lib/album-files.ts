/**
 * The files behind one of preamp's albums. Tags do not spell out folder names, so this goes by
 * the paths preamp indexed, and checks them against the library before anything is written.
 */
import { albumArtistOf } from "@/lib/album-order";
import * as libraryApi from "@/lib/library-api";
import { reverbApi } from "@/lib/reverb-api";

/** What preamp calls a file with no artist tag. */
const UNKNOWN_ARTIST = "Unknown Artist";

const parentDir = (path: string) => path.slice(0, path.lastIndexOf("/"));

/** Preamp's mount point can differ from ours, so take the longest tail that exists here. */
async function locate(preampPath: string): Promise<string> {
  const parts = preampPath.split("/").filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) {
    const path = parts.slice(i).join("/");
    if (await libraryApi.entryExists(path)) return path;
  }
  throw new Error(`"${preampPath}" is not in the library; try a rescan`);
}

async function albumTag(path: string): Promise<{ album: string; artist: string }> {
  const tags = await libraryApi.readTags(path);
  const folder = parentDir(path);
  return {
    // preamp falls back to the folder name and to "Unknown Artist" in the same way
    album: tags.album?.trim() || folder.slice(folder.lastIndexOf("/") + 1),
    artist: albumArtistOf(tags) ?? UNKNOWN_ARTIST,
  };
}

export async function albumFiles(artist: string, album: string): Promise<string[]> {
  const id = await libraryApi.findAlbumId(artist, album);
  const { song } = await reverbApi.getAlbum(id);
  if (!song?.length) throw new Error(`No tracks found for "${album}"`);

  return Promise.all(
    song.map(async ({ path }) => {
      const found = await locate(path ?? "");
      const tag = await albumTag(found);
      if (tag.album !== album.trim() || tag.artist !== artist.trim()) {
        throw new Error(`"${found}" is tagged "${tag.artist} - ${tag.album}"; try a rescan`);
      }
      return found;
    }),
  );
}

/** The one folder holding this album and no other, for writing its cover into. */
export async function albumCoverDir(artist: string, album: string): Promise<string> {
  const files = await albumFiles(artist, album);
  const [dir, ...others] = [...new Set(files.map(parentDir))];
  // One level down is an artist folder, whose cover would not be the album's
  if (others.length > 0 || !dir.includes("/")) {
    throw new Error(`"${album}" does not have an album folder of its own`);
  }
  const { entries } = await libraryApi.browse(dir);
  const rest = entries.filter((e) => e.type === "file" && !files.includes(e.path));
  const tags = await Promise.all(rest.map((e) => albumTag(e.path)));
  if (tags.some((tag) => tag.album !== album.trim())) {
    throw new Error(`"${dir}" also holds other albums`);
  }
  return dir;
}
