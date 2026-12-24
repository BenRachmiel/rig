import type { TagData } from "@/types/api";

type Tags = Partial<Pick<TagData, "artist" | "albumArtist" | "disc" | "track">> | null;

/** Who preamp files the album under: the album artist, else the track's own. */
export const albumArtistOf = (tags: Tags | undefined) => tags?.albumArtist?.trim() || tags?.artist?.trim() || null;

/** preamp's track order, which Reverb's `?track=` position counts in. A missing disc number means disc 1. */
export function compareTracks(a: { tags: Tags; path: string }, b: { tags: Tags; path: string }): number {
  return (
    (a.tags?.disc || 1) - (b.tags?.disc || 1) ||
    (a.tags?.track || 0) - (b.tags?.track || 0) ||
    (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  );
}
