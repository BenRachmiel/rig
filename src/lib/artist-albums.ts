import { libraryHref } from "@/lib/album-path";
import * as libraryApi from "@/lib/library-api";
import { artistFolderFor } from "@/lib/artist-folder";
import { cleanFilename } from "@/lib/folder-name";
import { reverbApi } from "@/lib/reverb-api";
import type { Track } from "@/lib/my-plays";
import type { AlbumSummary, LibraryEntry } from "@/types/api";

export const SHELF_COVER_PX = 384;

/** An album folder, with what preamp knows about it. */
export interface ShelfAlbum {
  /** Folder name. */
  name: string;
  href: string;
  coverSrc: string;
  /** Absent for a folder preamp has not indexed, which cannot be played. */
  indexed?: AlbumSummary;
}

/** Newest first; albums of unknown year last, by name. */
export function shelfAlbums(folder: string, entries: LibraryEntry[], indexed: AlbumSummary[]): ShelfAlbum[] {
  const byFolder = new Map(indexed.map((a) => [cleanFilename(a.name), a]));
  return entries
    .filter((e) => e.type === "directory")
    .map((e) => {
      const found = byFolder.get(e.name);
      return {
        name: e.name,
        href: libraryHref(folder, e.name),
        coverSrc: found?.coverArt
          ? reverbApi.coverArtUrl(found.coverArt, SHELF_COVER_PX)
          : libraryApi.coverDirUrl(e.path),
        indexed: found,
      };
    })
    .sort((a, b) => (b.indexed?.year || 0) - (a.indexed?.year || 0) || a.name.localeCompare(b.name));
}

/** The songs of the albums preamp has indexed, in shelf order. */
export async function loadTracks(albums: ShelfAlbum[]): Promise<Track[]> {
  const indexed = albums.flatMap((a) => a.indexed ?? []);
  const listed = await Promise.all(indexed.map((a) => reverbApi.getAlbum(a.id)));
  return listed.flatMap((found, i) => found.song.map((song, index) => ({ song, album: indexed[i], index })));
}

/** An artist by name or folder name. */
export async function loadArtist(name: string) {
  const folder = await artistFolderFor(name);
  const [{ entries }, artist] = await Promise.all([
    libraryApi.browse(folder),
    // Not worth failing the page for: the folders and their full-size covers still work
    reverbApi.findArtist(name).catch((e) => {
      console.warn("no artist photo, years or resized covers", e);
      return null;
    }),
  ]);
  return { folder, photo: artist?.coverArt, albums: shelfAlbums(folder, entries, artist?.album ?? []) };
}
