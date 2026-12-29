/** Everything a public page can say. What is not named here is never published. */
export interface PublicRange {
  plays: number;
  seconds: number;
  artists: { name: string; plays: number }[];
  albums: { name: string; artist: string; plays: number }[];
  tracks: { name: string; artist: string; plays: number }[];
  genres: { name: string; plays: number }[];
}

export const PUBLIC_RANGES = [
  { value: "30d", label: "30 days" },
  { value: "1y", label: "12 months" },
  { value: "all", label: "All time" },
] as const;

export type PublicRangeKey = (typeof PUBLIC_RANGES)[number]["value"];
export type Snapshot = Record<PublicRangeKey, PublicRange>;

export const PUBLIC_LISTS = [
  { key: "artists", title: "Top artists" },
  { key: "albums", title: "Top albums" },
  { key: "tracks", title: "Top tracks" },
  { key: "genres", title: "Genres" },
] as const;

export const MAX_PUBLIC_NAME = 40;

/** The signed-in user's own page. */
export interface SharePage {
  token: string;
  name: string;
  /** YYYY-MM-DD, UTC. */
  asOf: string;
}

/** As an admin sees anyone's. */
export interface ListedPage extends SharePage {
  userId: string;
}
