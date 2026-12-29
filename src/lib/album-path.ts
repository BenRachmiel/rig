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
