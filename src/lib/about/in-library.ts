/** Which library folder, if any, holds an artist MusicBrainz names. */
import { same } from "./lookup";
import { mbidOf } from "@/lib/discover/crawl";
import type { State } from "@/lib/discover/store";

export function folderFinder(state: State, folders: string[]) {
  const byId = new Map(folders.flatMap((f) => (mbidOf(state, f) ? [[mbidOf(state, f)!, f]] : [])));
  return <T extends { mbid: string; name: string }>(them: T): T & { folder?: string } => ({
    ...them,
    // A folder known to be someone else of the name is not theirs
    folder: byId.get(them.mbid) ?? folders.find((f) => !mbidOf(state, f) && same(them.name, f)),
  });
}
