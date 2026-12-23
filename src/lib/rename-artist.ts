import { cleanFilename } from "@/lib/folder-name";
import type { TagData } from "@/types/api";

export interface TaggedFile {
  path: string;
  tags: Pick<TagData, "artist" | "albumArtist">;
}

/**
 * The tag changes renaming `from` (an artist folder) to `to` needs, keyed by path. Featured and
 * compilation artists are left as they are.
 */
export function artistChanges(files: TaggedFile[], from: string, to: string) {
  const isOld = (name: string | null) => name !== null && (name === from || cleanFilename(name) === from);
  const changes = new Map<string, Record<string, string>>();
  for (const { path, tags } of files) {
    const change: Record<string, string> = {};
    if (isOld(tags.artist)) change.artist = to;
    if (isOld(tags.albumArtist) || (change.artist && !tags.albumArtist)) change.albumArtist = to;
    if (Object.keys(change).length === 0) continue;
    // Checked for every file up front, so an album is never left half retagged
    if (!path.toLowerCase().endsWith(".mp3")) throw new Error("Renaming needs the retagged tracks to be MP3");
    changes.set(path, change);
  }
  return changes;
}
