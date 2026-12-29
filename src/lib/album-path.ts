import { cleanFilename } from "@/lib/folder-name";
import type { SongID3 } from "@/types/api";

/** An album's page by preamp's id for it. */
export const albumIdHref = (id: string): string => `/library-album/${encodeURIComponent(id)}`;

/** The artist folder a song is in, or would be. */
export const artistFolderOf = ({ path, artist }: SongID3): string =>
  path?.split("/").filter(Boolean).at(-3) ?? cleanFilename(artist);

/** Where a song's album and artist are. The artist is the folder's, since only folders have a page. */
export const songLinks = (song: SongID3): { album: string; artist: string } => ({
  album: albumIdHref(song.albumId),
  artist: libraryHref(artistFolderOf(song)),
});

/**
 * The album page URL for one of preamp's file paths. Tags can differ from folder names, and
 * preamp's mount point can differ from ours, so only the last two folders count.
 */
export function albumHref(songPath: string): string | null {
  const parts = songPath.split("/").filter(Boolean);
  if (parts.length < 3) return null;
  const [artist, album] = parts.slice(-3, -1);
  return libraryHref(artist, album);
}

/** The page of an artist folder, or of one of its album folders. */
export const libraryHref = (artist: string, album?: string): string =>
  `/library/${[artist, album].flatMap((part) => (part ? [encodeURIComponent(part)] : [])).join("/")}`;
