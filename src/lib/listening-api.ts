import { readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";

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

/** Minutes east of UTC, as preamp expects (the opposite sign of getTimezoneOffset). */
export const localTzMinutes = () => -new Date().getTimezoneOffset();

/** IANA name, so that plays either side of a clock change land in the right hour. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const listeningApi = {
  /** `user` is for admins: another user's id, or "all". */
  get: async (range: ListeningRange, tz = localTzMinutes(), zone = localTimeZone(), user?: string): Promise<ListeningStats> => {
    // `tz` is all that older preamp builds read; `zone` wins where both are understood
    const query = new URLSearchParams({ range, tz: String(tz), zone, ...(user && { user }) });
    return readJson(await trackRequest(fetch(`/api/preamp/listening?${query}`)));
  },
};
