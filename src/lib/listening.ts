/** What listening stats are made of: for the server and the browser alike. */

export type ListeningRange = "7d" | "30d" | "90d" | "1y" | "all";

export const LISTENING_RANGES: { value: ListeningRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "Year" },
  { value: "all", label: "All time" },
];

export interface ListeningStats {
  range: ListeningRange;
  /** Series granularity: days for 7d–90d, months for 1y and all. */
  bucket: "day" | "month";
  totals: { plays: number; seconds: number; artists: number; albums: number; songs: number };
  /** Zero-filled, in the viewer's timezone; bucket is YYYY-MM-DD or YYYY-MM. */
  series: { bucket: string; plays: number; seconds: number }[];
  /** Plays per local hour of day, 24 entries. */
  byHour: number[];
  /** albumId is the artist's most-played album in the range: use it for artwork. */
  topArtists: { id: string; name: string; albumId: string; plays: number; seconds: number }[];
  topAlbums: { id: string; name: string; artist: string; plays: number; seconds: number }[];
  topSongs: { id: string; title: string; artist: string; albumId: string; plays: number; seconds: number }[];
  genres: { name: string; plays: number }[];
}

/**
 * What the dashboard draws. A public page has less: the three fields about when somebody listens are
 * absent together when its owner keeps that private.
 */
export type DashboardStats = Pick<ListeningStats, "totals" | "topArtists" | "genres"> &
  Partial<Pick<ListeningStats, "bucket" | "series" | "byHour">> & {
    topAlbums: Omit<ListeningStats["topAlbums"][number], "seconds">[];
    topSongs: Omit<ListeningStats["topSongs"][number], "seconds">[];
  };
