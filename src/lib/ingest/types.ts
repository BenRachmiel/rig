/** Shared by the server and the import page. */
import type { LyricsInFile } from "@/lib/lyrics";

export interface TrackTags {
  title: string | null;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  year: number | null;
  genre: string | null;
  /** "3" or "3/12", as the file has it. */
  track: string | null;
  disc: string | null;
}

export interface InboxFile {
  /** Short handle the model uses instead of a path: T1, C1. */
  id: string;
  file: string;
  size: number;
  mtimeMs: number;
}

export interface InboxTrack extends InboxFile {
  sec: number;
  kbps: number;
  tags: TrackTags;
  hasArt: boolean;
  /** Already in the file. */
  lyrics: LyricsInFile;
}

export interface InboxFolder {
  /** F1, F2… */
  id: string;
  /** Relative to the inbox. */
  path: string;
  tracks: InboxTrack[];
  images: InboxFile[];
  other: string[];
}

/** One edition of a MusicBrainz album. */
export interface Candidate {
  /** R1, R2… */
  id: string;
  /** Null when the track list was made from the files instead. */
  releaseGroup: string | null;
  type: string;
  /** What sets it apart from the album's other editions: "2 × CD, 10 + 3 tracks". */
  edition: string;
  artist: string;
  album: string;
  year: string;
  /** `position` is "disc-track". */
  tracks: { position: string; title: string; artist: string; sec: number }[];
  inLibrary: boolean;
  /** Something the owner should check, shown with the staged album. */
  warning?: string;
}

export interface PlannedImport {
  folders: string[];
  release: string;
  /** Track ID -> position. */
  tracks: Record<string, string>;
  /** An image ID, "embedded", "archive" or "none"; null for the automatic choice. */
  cover: string | null;
}

export interface Plan {
  imports: PlannedImport[];
  leave: { folder: string; reason: string }[];
}

/** Hand-made corrections to what MusicBrainz says. */
export interface AlbumEdits {
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  /** Track ID -> title. */
  titles?: Record<string, string>;
  cover?: string;
  /** Two tracks that trade places. */
  swap?: [string, string];
  /** Set by the server when a picture is uploaded, so that its address changes with it. */
  uploaded?: number;
}

/** A file or folder in the inbox. */
export interface InboxEntry {
  name: string;
  /** Relative to the inbox. */
  path: string;
  dir: boolean;
  size: number;
}

export interface CoverOption {
  key: string;
  label: string;
  url: string | null;
}

export interface TrackLyrics {
  state: "synced" | "plain" | "instrumental" | "missing" | "failed";
  /** What gets written: LRC when synced. Empty when the file keeps what it has. */
  text: string;
}

export interface StagedTrack {
  id: string;
  /** Relative to the inbox. */
  from: string;
  /** File name in the album folder. */
  to: string;
  before: TrackTags;
  after: TrackTags;
  sec: number;
  expectedSec: number;
  /** null until they have been looked up. */
  lyrics: TrackLyrics | null;
}

export interface StagedAlbum {
  id: string;
  /** Inbox folders it comes from. */
  sources: string[];
  /** Folder in the library. */
  dest: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  releaseGroup: string | null;
  cover: string;
  covers: CoverOption[];
  tracks: StagedTrack[];
  /** Left-over files that go when the album is imported, relative to the inbox. */
  deletes: string[];
  warnings: string[];
  /** Anything here keeps the album from being imported. */
  problems: string[];
  /** What the last message changed. */
  changes: string[];
  status: "staged" | "importing" | "imported" | "failed";
  error: string | null;
}

/** An edition the owner can pick for a rip. */
export interface EditionOption {
  id: string;
  artist: string;
  album: string;
  year: string;
  edition: string;
  /** Tracks of the rip that fit by title or length, out of `total`. */
  matched: number;
  total: number;
  /** Tracks of the edition that the rip does not have. */
  missing: number;
  /** Files it has no place for. With any of these it cannot be picked. */
  unplaced: string[];
  inLibrary: boolean;
  /** Already staged for this rip. */
  current: boolean;
}

export interface LeftFolder {
  /** For finding its album; null when there is none to find. */
  id: string | null;
  path: string;
  reason: string;
}

export interface TranscriptEntry {
  id: number;
  role: "owner" | "model" | "note";
  text: string;
  thinking?: string;
  /** The model's answer as it came. */
  output?: string;
  streaming?: boolean;
  /** The program refused this answer, so what it says did not happen. */
  rejected?: boolean;
}

export interface IngestView {
  /** Whether a model is set up. */
  configured: boolean;
  phase: "idle" | "scanning" | "thinking" | "importing";
  detail: string;
  error: string | null;
  /** Changes with the staged albums, so an approval only counts for what was on screen. */
  revision: number;
  scanned: boolean;
  albums: StagedAlbum[];
  left: LeftFolder[];
  transcript: TranscriptEntry[];
  /** Messages waiting for the model to finish. */
  queued: number;
}
