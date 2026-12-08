/**
 * The album page URL for one of preamp's file paths. Tags can differ from folder names, and
 * preamp's mount point can differ from ours, so only the last two folders count.
 */
export function albumHref(songPath: string): string | null {
  const parts = songPath.split("/").filter(Boolean);
  if (parts.length < 3) return null;
  const [artist, album] = parts.slice(-3, -1);
  return `/library/${encodeURIComponent(artist)}/${encodeURIComponent(album)}`;
}
