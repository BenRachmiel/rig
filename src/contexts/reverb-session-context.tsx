"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { reverbReducer, initialState, type ReverbAction, type QueueItem, type ReverbState } from "@/app/reverb/reducer";
import { usePlayback } from "@/contexts/playback-context";
import { artistFolderOf } from "@/lib/album-path";
import { cleanFilename } from "@/lib/folder-name";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";

export interface AlbumName {
  artist: string;
  name: string;
}

/** An album on its way, and the track of it that was chosen, if one was. */
type Pending = AlbumName & { startIndex?: number };

/** Tags and preamp need not agree on case. */
export const sameAlbum = (a: AlbumName | null | undefined, b: AlbumName) =>
  !!a && a.artist.toLowerCase() === b.artist.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

/** Whether the track that is on is from this album, whatever the queue was started from. */
export function isAlbumOn({ phase, album, queue, albumTrackIndex }: ReverbState, wanted: AlbumName): boolean {
  const song = phase === "album" ? queue[albumTrackIndex]?.song : undefined;
  if (!song) return false;
  if (song.albumId === album?.id) return sameAlbum(album, wanted);
  // The song names only its own artist, who need not be the album's; its folder is
  return sameAlbum({ artist: song.artist, name: song.album }, wanted)
    || sameAlbum({ artist: artistFolderOf(song), name: song.album }, { ...wanted, artist: cleanFilename(wanted.artist) });
}

export interface ReverbSession {
  state: ReverbState;
  dispatch: (action: ReverbAction) => void;
  /** Leave the clip for its album. */
  commit: () => void;
  /**
   * Play a named album, replacing whatever is on. Asked for what is on already (with no `startIndex`
   * the album, else that track of it), it pauses or resumes; without `toggle` it never pauses.
   */
  loadAlbum: (artist: string, album: string, startIndex?: number, toggle?: boolean) => void;
  /** Play these songs, replacing whatever is on. */
  playSongs: (songs: SongID3[], options?: { startIndex?: number; shuffle?: boolean }) => void;
  /** Add songs to the end of the queue, or right after the track that is on. With nothing on, play them, and answer true. */
  enqueue: (songs: SongID3[], next?: boolean) => boolean;
  unqueue: (key: number) => void;
  /** Put a place in the queue before another, or last. */
  move: (key: number, before: number | null) => void;
  /** The album being fetched to be played. */
  pending: Pending | null;
  /** Repeat the load that ended in `state.error`. */
  retry: () => void;
  /** Stop the album and go on with clips: the ones it came from, or new ones. */
  toClips: () => void;
  /** Stop and forget the session. */
  end: () => void;
}

const ReverbSessionContext = createContext<ReverbSession | null>(null);

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The clip queue and album choice. Above the pages, so an album carries on as the user moves about. */
export function ReverbSessionProvider({ children }: { children: React.ReactNode }) {
  const engine = usePlayback();
  const [state, dispatch] = useReducer(reverbReducer, initialState);
  /** The session a fetch is running for, or null. */
  const fetchingRef = useRef<number | null>(null);
  /** Bumped when the session is replaced, so that late responses are dropped. */
  const sessionRef = useRef(0);
  /** The album asked for by name, or null when albums come from clips. */
  const directLoadRef = useRef<{ artist: string; album: string; startIndex?: number } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const setLoading = useCallback((album: Pending | null) => {
    pendingRef.current = album;
    setPending(album);
  }, []);
  /** Bumped for each album asked for by name, so that only the last one lands. */
  const loadRef = useRef(0);
  /** The album that was on plays while the next loads. */
  const keptRef = useRef(false);
  /** What became of that album meanwhile: paused by the listener, or finished. */
  const pausedRef = useRef(false);
  const endedRef = useRef(false);
  /** Songs queued while an album was loading, to follow it. */
  const queuedRef = useRef<{ songs: SongID3[]; next?: boolean }[]>([]);
  /** For callbacks that outlive the render, such as after a fetch. */
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  /** The queue as the engine has it, for reading the places it reports. */
  const handedRef = useRef<QueueItem[]>([]);
  const cancelLoad = useCallback(() => {
    ++loadRef.current;
    keptRef.current = false;
    setLoading(null);
  }, [setLoading]);
  /** The queue start that has been handed to the engine. */
  const startRef = useRef<object | null>(null);
  const onReverb = usePathname().startsWith("/reverb");

  const { setCallbacks, clearCallbacks, stop, playAlbumTrack, setQueue, pause, resume, wantsPlay, pauseRequested } = engine;

  // Only a change while something is loading counts: picking an album while paused asks to play
  useEffect(() => {
    if (pendingRef.current) pausedRef.current = pauseRequested;
  }, [pauseRequested]);

  const end = useCallback(() => {
    ++sessionRef.current;
    cancelLoad();
    queuedRef.current = [];
    pausedRef.current = false;
    stop();
    dispatch({ type: "RESET" });
  }, [stop, cancelLoad]);

  const toClips = useCallback(() => {
    stop();
    dispatch({ type: "ABANDON_ALBUM" });
  }, [stop]);

  // Clips are auditions, heard on the Reverb screen only. An album that was chosen carries on.
  useEffect(() => {
    if (onReverb || !(state.phase === "clip" || state.phase === "loading" || state.error)) return;
    // Albums are started from other pages too, where nothing else would show why one did not
    if (state.error) toast.error(state.error, { id: "playback" });
    end();
  }, [onReverb, state.phase, state.error, end]);

  useEffect(() => {
    setCallbacks({
      onClipEnd: (skipped) => dispatch({ type: "SKIP", manual: skipped }),
      onCrossfadeStart: () => dispatch({ type: "SKIP" }),
      onAlbumTrackChange: (index) => dispatch({ type: "TRACK_CHANGE", key: handedRef.current[index].key }),
      // A finished album just ends, unless the next is on its way; clips start when asked for
      onAlbumEnd: () => {
        if (pendingRef.current) endedRef.current = true;
        else end();
      },
    });
    return clearCallbacks;
  }, [setCallbacks, clearCallbacks, end]);

  const commit = useCallback(() => {
    cancelLoad();
    stop();
    directLoadRef.current = null;
    dispatch({ type: "COMMIT" });
  }, [stop, cancelLoad]);

  const playSongs = useCallback<ReverbSession["playSongs"]>((songs, options) => {
    if (songs.length === 0) return;
    ++sessionRef.current;
    cancelLoad();
    queuedRef.current = [];
    pausedRef.current = false;
    directLoadRef.current = null;
    if (stateRef.current.phase !== "album") stop();
    dispatch({ type: "PLAY_SONGS", songs, ...options });
  }, [cancelLoad, stop]);

  const enqueue = useCallback<ReverbSession["enqueue"]>((songs, next) => {
    const { phase } = stateRef.current;
    if (pendingRef.current || phase === "album_loading") queuedRef.current.push({ songs, next });
    else if (phase === "album") dispatch({ type: "ENQUEUE", songs, next });
    else {
      playSongs(songs);
      return true;
    }
    return false;
  }, [playSongs]);

  // What was queued during a load goes behind whatever came of it
  useEffect(() => {
    if (pending || state.phase !== "album") return;
    for (const { songs, next } of queuedRef.current.splice(0)) dispatch({ type: "ENQUEUE", songs, next });
  }, [pending, state.phase]);

  const loadAlbum = useCallback((artist: string, album: string, startIndex?: number, toggle = true) => {
    const wanted = { artist, name: album, startIndex };
    // A chosen track counts as on only where the queue still has it
    const chosen = startIndex === undefined ? undefined : state.album?.song[startIndex]?.id;
    const at = state.queue[state.albumTrackIndex]?.song.id === chosen
      ? state.albumTrackIndex
      : state.queue.findIndex((i) => i.song.id === chosen);
    const listed = startIndex === undefined || (sameAlbum(state.album, wanted) && at >= 0);
    if (isAlbumOn(state, wanted) && listed) {
      // Back to what is on: whatever else was on its way is no longer wanted
      const ran = pendingRef.current && endedRef.current;
      if (pendingRef.current) cancelLoad();
      // One that ran out meanwhile starts over, as resuming would only replay its last track
      if (ran) playAlbumTrack(startIndex === undefined ? 0 : at);
      else if (startIndex !== undefined && at !== state.albumTrackIndex) playAlbumTrack(at);
      else if (!wantsPlay) resume();
      else if (toggle) pause();
      return;
    }
    // Asked for again while loading; a track of it chosen meanwhile starts over, to begin there
    if (sameAlbum(pendingRef.current, wanted) && startIndex === undefined) return;

    queuedRef.current = [];
    const load = ++loadRef.current;
    // An album that is on plays until the next one can, so that there is no silence in between
    const keep = state.phase === "album";
    keptRef.current = keep;
    pausedRef.current = false;
    endedRef.current = false;
    if (!keep) {
      ++sessionRef.current;
      stop();
      directLoadRef.current = { artist, album, startIndex };
      dispatch({ type: "DIRECT_ALBUM_LOADING" });
    }
    setLoading(wanted);

    const fail = (reason: string) => {
      const text = `Could not play "${album}": ${reason}`;
      const queued = queuedRef.current.flatMap((q) => q.songs);
      if (queued.length && (!keep || endedRef.current)) {
        toast.error(text, { id: "playback" });
        return playSongs(queued);
      }
      if (!keep) return dispatch({ type: "ERROR", message: text });
      toast.error(text, { id: "playback" });
      // Nothing is left of what was on
      if (endedRef.current) end();
    };
    reverbApi.findAlbum(artist, album).then(
      (found) => {
        if (loadRef.current !== load) return;
        keptRef.current = false;
        setLoading(null);
        const { queue, albumTrackIndex } = stateRef.current;
        // The very track that is on, in a queue that was not started from its album
        if (keep && startIndex !== undefined && found && found.song[startIndex]?.id === queue[albumTrackIndex]?.song.id) {
          if (!wantsPlay) resume();
          else if (toggle) pause();
        } else if (found) dispatch({ type: "DIRECT_ALBUM", album: found, startIndex });
        else fail(`not found by "${artist}"`);
      },
      (e) => {
        if (loadRef.current !== load) return;
        keptRef.current = false;
        setLoading(null);
        fail(message(e, "Failed to load album"));
      },
    );
  }, [stop, end, cancelLoad, playAlbumTrack, playSongs, pause, resume, wantsPlay, setLoading, state]);

  const unqueue = useCallback((key: number) => dispatch({ type: "UNQUEUE", key }), []);
  const move = useCallback((key: number, before: number | null) => dispatch({ type: "MOVE", key, before }), []);

  // Leaving the album that was kept on (back to clips) also drops the one that was to follow it
  useEffect(() => {
    if (keptRef.current && state.phase !== "album") cancelLoad();
  }, [state.phase, cancelLoad]);

  const fetchPool = useCallback(async () => {
    const session = sessionRef.current;
    if (fetchingRef.current === session) return;
    fetchingRef.current = session;
    try {
      const songs = await reverbApi.getRandomSongs(20);
      if (sessionRef.current === session) dispatch({ type: "POOL_LOADED", songs });
    } catch (e) {
      if (sessionRef.current === session) dispatch({ type: "POOL_FAILED", message: message(e, "Failed to fetch songs") });
    } finally {
      if (fetchingRef.current === session) fetchingRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (state.phase !== "loading") return;
    directLoadRef.current = null;
    fetchPool();
  }, [state.phase, fetchPool]);

  useEffect(() => {
    if (state.needsRefill) fetchPool();
  }, [state.needsRefill, fetchPool]);

  useEffect(() => {
    if (state.phase === "clip" && state.currentClip) engine.playClip(state.currentClip, state.quick);
    // Only a new clip starts playback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.currentClip]);

  useEffect(() => {
    // Direct loads fetch by name, not through the current clip
    if (state.phase !== "album_loading" || !state.currentClip || directLoadRef.current) return;
    const session = sessionRef.current;
    reverbApi.getAlbum(state.currentClip.song.albumId).then(
      (album) => {
        if (sessionRef.current === session) dispatch({ type: "ALBUM_LOADED", album });
      },
      (e) => {
        if (sessionRef.current === session) dispatch({ type: "ERROR", message: message(e, "Failed to load album") });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  useEffect(() => {
    if (state.phase !== "album") return;
    const songs = state.queue.map((i) => i.song);
    handedRef.current = state.queue;
    if (startRef.current === state.start) return setQueue(songs, state.albumTrackIndex, state.repeat);
    startRef.current = state.start;
    engine.playAlbum(songs, state.albumTrackIndex, pausedRef.current, state.repeat);
    pausedRef.current = false;
    // The engine moves along the queue by itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.start, state.queue, state.repeat]);

  const canRetryAlbum = state.currentClip !== null;
  const retry = useCallback(() => {
    const direct = directLoadRef.current;
    if (direct) loadAlbum(direct.artist, direct.album, direct.startIndex);
    else if (canRetryAlbum) commit();
    else dispatch({ type: "RESTART" });
  }, [canRetryAlbum, commit, loadAlbum]);

  const value = useMemo(
    () => ({ state, dispatch, commit, loadAlbum, playSongs, enqueue, unqueue, move, pending, retry, toClips, end }),
    [state, commit, loadAlbum, playSongs, enqueue, unqueue, move, pending, retry, toClips, end],
  );
  return <ReverbSessionContext value={value}>{children}</ReverbSessionContext>;
}

export function useReverbSession(): ReverbSession {
  const ctx = useContext(ReverbSessionContext);
  if (!ctx) throw new Error("useReverbSession must be used within ReverbSessionProvider");
  return ctx;
}
