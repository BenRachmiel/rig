import type { SongID3, AlbumWithSongsID3 } from "@/types/api";

export interface Clip {
  song: SongID3;
  seekOffset: number;
  duration: number;
}

/** A place in the queue. The key tells apart a song queued twice. */
export interface QueueItem {
  key: number;
  song: SongID3;
}

export const REPEATS = ["off", "all", "one"] as const;
export type Repeat = (typeof REPEATS)[number];

export type Phase = "idle" | "loading" | "clip" | "album_loading" | "album";

/** A star or rating set this session, newer than what the album was loaded with. */
export interface Annotation {
  starred?: boolean;
  rating?: number;
}

export interface ReverbState {
  phase: Phase;
  pool: SongID3[];
  poolIndex: number;
  currentClip: Clip | null;
  previousClip: Clip | null;
  /** The listener asked for the current clip, so it should start at once. */
  quick: boolean;
  /** What the queue was started from, when that was an album. */
  album: AlbumWithSongsID3 | null;
  queue: QueueItem[];
  /** Where in the queue playback is. */
  albumTrackIndex: number;
  /** The queue in its own order while it is shuffled, else null. */
  unshuffled: QueueItem[] | null;
  repeat: Repeat;
  nextKey: number;
  /** Replaced whenever a queue starts from scratch, so that a change to one that is on can be told apart. */
  start: object | null;
  needsRefill: boolean;
  /** The last refill failed. What is queued still plays. */
  refillFailed: boolean;
  /** The queue ran out: move on as soon as more arrives. */
  awaitingClip: boolean;
  /** By song id. */
  annotations: Record<string, Annotation>;
  /** Why loading stopped; only set when idle. */
  error: string | null;
}

export type ReverbAction =
  | { type: "POOL_LOADED"; songs: SongID3[] }
  | { type: "POOL_FAILED"; message: string }
  | { type: "REFILL" }
  | { type: "SKIP"; manual?: boolean }
  | { type: "BACK" }
  | { type: "COMMIT" }
  | { type: "ALBUM_LOADED"; album: AlbumWithSongsID3 }
  | { type: "TRACK_CHANGE"; key: number }
  | { type: "PLAY_SONGS"; songs: SongID3[]; startIndex?: number; shuffle?: boolean }
  | { type: "ENQUEUE"; songs: SongID3[]; next?: boolean }
  | { type: "UNQUEUE"; key: number }
  | { type: "MOVE"; key: number; before: number | null }
  | { type: "SHUFFLE" }
  | { type: "REPEAT" }
  | { type: "ANNOTATE"; songId: string; change: Annotation }
  | { type: "RESTART" }
  | { type: "RESET" }
  | { type: "ABANDON_ALBUM" }
  | { type: "DIRECT_ALBUM_LOADING" }
  | { type: "DIRECT_ALBUM"; album: AlbumWithSongsID3; startIndex?: number }
  | { type: "ERROR"; message: string };

export const CLIP_DURATION = 30;

export function makeClip(song: SongID3, clipDuration = CLIP_DURATION): Clip {
  if (song.duration <= clipDuration) {
    return { song, seekOffset: 0, duration: song.duration };
  }

  const margin = song.duration * 0.25;
  const maxStart = song.duration * 0.75 - clipDuration;
  const seekOffset = Math.max(0, margin + Math.random() * (maxStart - margin));

  return { song, seekOffset, duration: clipDuration };
}

export const initialState: ReverbState = {
  phase: "idle",
  pool: [],
  poolIndex: 0,
  currentClip: null,
  previousClip: null,
  quick: false,
  album: null,
  queue: [],
  albumTrackIndex: 0,
  unshuffled: null,
  repeat: "off",
  nextKey: 0,
  start: null,
  needsRefill: false,
  refillFailed: false,
  awaitingClip: false,
  annotations: {},
  error: null,
};

const REFILL_THRESHOLD = 5;

/** The queue part of the state, started from these songs. */
const startQueue = ({ nextKey }: ReverbState, songs: SongID3[], index = 0) => ({
  // Never a key of the queue before: a row of that may still be held
  queue: songs.map((song, i) => ({ key: nextKey + i, song })),
  albumTrackIndex: index,
  unshuffled: null,
  nextKey: nextKey + songs.length,
  start: {},
});

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const insertAfter = (items: QueueItem[], key: number, added: QueueItem[]) => {
  const at = items.findIndex((i) => i.key === key) + 1;
  return [...items.slice(0, at), ...added, ...items.slice(at)];
};

export function reverbReducer(state: ReverbState, action: ReverbAction): ReverbState {
  switch (action.type) {
    case "POOL_LOADED": {
      const pool = [...state.pool, ...action.songs];
      // Don't overwrite album/album_loading phases with clip view, but keep a refill for the way back
      if (state.phase === "album" || state.phase === "album_loading") {
        return state.currentClip ? { ...state, pool, needsRefill: false } : state;
      }
      if (pool.length === 0) {
        return { ...state, phase: "idle", error: "No songs found in library" };
      }
      // Only create a clip if we don't already have one (first load).
      // Refills just extend the pool — the current clip stays as-is.
      if (state.currentClip) {
        const refilled = { ...state, pool, needsRefill: false, refillFailed: action.songs.length === 0, awaitingClip: false };
        return state.awaitingClip && !refilled.refillFailed ? reverbReducer(refilled, { type: "SKIP", manual: true }) : refilled;
      }
      const clip = makeClip(pool[state.poolIndex]);
      return {
        ...state,
        phase: "clip",
        pool,
        currentClip: clip,
        needsRefill: false,
        error: null,
      };
    }

    case "POOL_FAILED": {
      if (state.phase === "loading") return { ...state, phase: "idle", error: action.message };
      // Cleared, so that the next skip asks again
      return { ...state, needsRefill: false, refillFailed: true };
    }

    case "REFILL": {
      return { ...state, needsRefill: true, refillFailed: false };
    }

    case "SKIP": {
      if (state.phase !== "clip" || !state.currentClip) return state;
      const nextIndex = state.poolIndex + 1;
      if (nextIndex >= state.pool.length) {
        return { ...state, needsRefill: true, refillFailed: false, awaitingClip: true };
      }
      const clip = makeClip(state.pool[nextIndex]);
      return {
        ...state,
        poolIndex: nextIndex,
        previousClip: state.currentClip,
        currentClip: clip,
        quick: !!action.manual,
        needsRefill: state.pool.length - nextIndex <= REFILL_THRESHOLD,
        refillFailed: false,
      };
    }

    case "BACK": {
      if (state.phase !== "clip" || !state.previousClip) return state;
      return {
        ...state,
        poolIndex: Math.max(0, state.poolIndex - 1),
        currentClip: state.previousClip,
        previousClip: null,
        quick: true,
        awaitingClip: false,
      };
    }

    case "COMMIT": {
      // Idle with a clip: loading its album failed, and this is the retry
      if ((state.phase !== "clip" && state.phase !== "idle") || !state.currentClip) return state;
      return { ...state, phase: "album_loading", awaitingClip: false, error: null };
    }

    case "ALBUM_LOADED": {
      return {
        ...state,
        phase: "album",
        album: action.album,
        ...startQueue(state, action.album.song),
      };
    }

    case "TRACK_CHANGE": {
      const at = state.queue.findIndex((i) => i.key === action.key);
      return state.phase === "album" && at >= 0 ? { ...state, albumTrackIndex: at } : state;
    }

    case "PLAY_SONGS": {
      if (action.songs.length === 0) return state;
      const started: ReverbState = {
        ...initialState,
        annotations: state.annotations,
        repeat: state.repeat,
        phase: "album",
        ...startQueue(state, action.songs, action.startIndex),
      };
      if (!action.shuffle) return started;
      // Shuffled from the start, so any song may come first
      const queue = shuffled(started.queue);
      return { ...started, queue, unshuffled: started.queue };
    }

    case "ENQUEUE": {
      if (state.phase !== "album") return state;
      const added = action.songs.map((song, i) => ({ key: state.nextKey + i, song }));
      const current = state.queue[state.albumTrackIndex].key;
      const add = (items: QueueItem[]) => (action.next ? insertAfter(items, current, added) : [...items, ...added]);
      return {
        ...state,
        queue: add(state.queue),
        unshuffled: state.unshuffled && add(state.unshuffled),
        nextKey: state.nextKey + added.length,
      };
    }

    case "UNQUEUE": {
      const at = state.queue.findIndex((i) => i.key === action.key);
      if (at < 0 || at === state.albumTrackIndex) return state;
      const without = (items: QueueItem[]) => items.filter((i) => i.key !== action.key);
      return {
        ...state,
        queue: without(state.queue),
        unshuffled: state.unshuffled && without(state.unshuffled),
        albumTrackIndex: state.albumTrackIndex - (at < state.albumTrackIndex ? 1 : 0),
      };
    }

    case "MOVE": {
      const item = state.queue.find((i) => i.key === action.key);
      if (!item || action.key === action.before) return state;
      const current = state.queue[state.albumTrackIndex].key;
      const rest = state.queue.filter((i) => i !== item);
      const at = action.before === null ? rest.length : rest.findIndex((i) => i.key === action.before);
      if (at < 0) return state;
      const queue = [...rest.slice(0, at), item, ...rest.slice(at)];
      return { ...state, queue, albumTrackIndex: queue.findIndex((i) => i.key === current) };
    }

    case "SHUFFLE": {
      if (state.phase !== "album") return state;
      const current = state.queue[state.albumTrackIndex];
      if (state.unshuffled) {
        const queue = state.unshuffled;
        return { ...state, queue, unshuffled: null, albumTrackIndex: queue.findIndex((i) => i.key === current.key) };
      }
      const queue = [current, ...shuffled(state.queue.filter((i) => i !== current))];
      return { ...state, queue, unshuffled: state.queue, albumTrackIndex: 0 };
    }

    case "REPEAT": {
      return { ...state, repeat: REPEATS[(REPEATS.indexOf(state.repeat) + 1) % REPEATS.length] };
    }

    case "ANNOTATE": {
      const { songId, change } = action;
      return { ...state, annotations: { ...state.annotations, [songId]: { ...state.annotations[songId], ...change } } };
    }

    case "RESET": {
      return { ...initialState, annotations: state.annotations };
    }

    case "ABANDON_ALBUM": {
      if (state.phase !== "album") return state;
      // Return to clip mode if we have pool songs, otherwise restart
      if (state.pool.length > 0 && state.poolIndex < state.pool.length) {
        const clip = makeClip(state.pool[state.poolIndex]);
        return {
          ...state,
          phase: "clip",
          currentClip: clip,
          album: null,
          queue: [],
          unshuffled: null,
          albumTrackIndex: 0,
        };
      }
      return { ...initialState, annotations: state.annotations, phase: "loading" };
    }

    case "DIRECT_ALBUM_LOADING": {
      return { ...state, phase: "album_loading", error: null };
    }

    case "DIRECT_ALBUM": {
      return {
        ...initialState,
        annotations: state.annotations,
        repeat: state.repeat,
        phase: "album",
        album: action.album,
        ...startQueue(state, action.album.song, action.startIndex),
      };
    }

    case "RESTART": {
      return { ...initialState, annotations: state.annotations, phase: "loading" };
    }

    case "ERROR": {
      return { ...state, phase: "idle", error: action.message };
    }

    default:
      return state;
  }
}
