import type { AlbumWithSongsID3 } from "@/types/api";

/**
 * Song id → "track/of how many" on its disc, the latter the highest track number there: counting files
 * would count two copies twice. A song without a track number has none.
 */
export function trackPlaces(albums: Pick<AlbumWithSongsID3, "song">[]): Map<string, string> {
  return new Map(albums.flatMap(({ song }) => song.flatMap((s): [string, string][] => {
    if (!s.track) return [];
    const disc = song.filter((other) => (other.discNumber || 1) === (s.discNumber || 1));
    return [[s.id, `${s.track}/${Math.max(...disc.map((other) => other.track || 0))}`]];
  })));
}
