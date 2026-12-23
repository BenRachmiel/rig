/**
 * Folder names the way gain makes them from tags (clean_filename in gain/backend/src/util.rs).
 * Safe in the browser.
 */
export function cleanFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, "").replace(/^[. ]+|[. ]+$/g, "");
}

/** The folder for an artist, refusing a name that leaves nothing to call it. */
export function artistFolder(artist: string): string {
  const folder = cleanFilename(artist);
  if (!folder) throw new Error(`"${artist}" cannot be used as a folder name`);
  return folder;
}

/** Where a file goes when its artist becomes `artist`. */
export function artistPath(songPath: string, artist: string): string {
  const parts = songPath.split("/");
  const rest = parts.length > 1 ? parts.slice(1) : parts;
  return [artistFolder(artist), ...rest].join("/");
}
