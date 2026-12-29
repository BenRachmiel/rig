import { cleanFilename } from "@/lib/folder-name";
import type { ArtistSummary } from "@/types/api";

/** Artist name, and the folder named after it -> the id of their photo. */
export function photosByName(artists: ArtistSummary[]): Map<string, string> {
  const by = (key: (name: string) => string) =>
    artists.flatMap(({ name, coverArt }): [string, string][] => (coverArt ? [[key(name), coverArt]] : []));
  // Last wins: a name spelled exactly so comes before a folder's version of another
  return new Map([...by(cleanFilename), ...by((name) => name)]);
}
