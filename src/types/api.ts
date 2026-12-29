// Preamp types
export type UserStatus = "pending" | "active" | "disabled";
export type Role = "admin" | "listener";

/** The signed-in user. */
export interface Me {
  /** preamp's permanent id, which everything is keyed by; the name is for showing. */
  id: string;
  username: string;
  status: UserStatus;
  admin: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  role: Role;
  createdAt: string;
  superadmin: boolean;
  /** Not yours to change: yourself, a superadmin, or another admin unless you are one. */
  locked: boolean;
  /** Only superadmins grant and remove admin. */
  roleLocked: boolean;
}

export interface Credential {
  id: string;
  userId: string;
  username: string;
  client_name: string;
  legacy_auth: boolean;
  created_at: string;
  expires_at: string;
  expired: boolean;
  /** Its plays are not recorded. */
  no_history: boolean;
  /** It cannot change stars, ratings or playlists. */
  read_only: boolean;
  secret?: string;
}

export interface Stats {
  artists: number;
  albums: number;
  songs: number;
  albums_missing_art: number;
  songs_unknown_artist: number;
  songs_no_genre: number;
  songs_no_year: number;
  songs_zero_duration: number;
  albums_no_year: number;
  albums_no_genre: number;
  albums_missing_lyrics: number;
}

export interface ScanStatus {
  scanning: boolean;
  count: number;
}

// Issue types
export interface SongIssue {
  title: string;
  artist: string;
  album: string;
  path: string;
  genre: string;
  year: number;
  duration: number;
}

export interface AlbumIssue {
  name: string;
  artist: string;
  year: number;
  genre: string;
  song_count: number;
}

export interface IssuesResponse {
  items: SongIssue[] | AlbumIssue[];
  total: number;
}

// Subsonic (Reverb)
export interface SongID3 {
  id: string;
  title: string;
  album: string;
  artist: string;
  albumId: string;
  artistId: string;
  track: number;
  discNumber?: number;
  year: number;
  genre: string;
  duration: number;
  size: number;
  suffix: string;
  bitRate: number;
  contentType: string;
  coverArt: string;
  path?: string;
  starred?: string;
  userRating?: number;
  replayGain?: ReplayGain;
}

/** OpenSubsonic replayGain: gains in dB, peaks as linear amplitude. */
export interface ReplayGain {
  trackGain?: number;
  albumGain?: number;
  trackPeak?: number;
  albumPeak?: number;
}

export interface StructuredLyric {
  lang: string;
  synced: boolean;
  line: { start?: number; value: string }[];
}

export interface AlbumWithSongsID3 {
  id: string;
  name: string;
  artist: string;
  artistId: string;
  coverArt: string;
  songCount: number;
  duration: number;
  year: number;
  genre: string;
  created: string;
  song: SongID3[];
}

export interface PlaylistSummary {
  id: string;
  name: string;
  /** The name of whoever made it. */
  owner: string;
  songCount: number;
  duration: number;
}

export type Playlist = PlaylistSummary & { entry: SongID3[] };

export type AlbumSummary = Omit<AlbumWithSongsID3, "song">;

export interface ArtistSummary {
  id: string;
  name: string;
  /** Their photo, else one of their album covers. */
  coverArt?: string;
}

export interface SubsonicResponse<T> {
  "subsonic-response": T & { status: string };
}

// Library types
export interface LibraryEntry {
  name: string;
  type: "directory" | "file";
  path: string;
}

/** How much a background run redoes: what is missing or out of date, only what is missing, or all of it. */
export const RUN_MODES = ["update", "gaps", "all"] as const;
export type RunMode = (typeof RUN_MODES)[number];

export interface MusicBrainzResult {
  id: string;
  title: string;
  artist: string;
  year: string;
  genre: string;
}

export interface TagData {
  title: string | null;
  artist: string | null;
  album: string | null;
  albumArtist: string | null;
  genre: string | null;
  year: number | null;
  track: number | null;
  trackTotal: number | null;
  disc: number | null;
  duration: number | null;
  bitrate: number | null;
  hasCover: boolean;
}
