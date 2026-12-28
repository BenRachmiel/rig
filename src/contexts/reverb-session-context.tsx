"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { reverbReducer, initialState, type ReverbAction, type ReverbState } from "@/app/reverb/reducer";
import { usePlayback } from "@/contexts/playback-context";
import { reverbApi } from "@/lib/reverb-api";

export interface AlbumName {
  artist: string;
  name: string;
}

/** Tags and preamp need not agree on case. */
export const sameAlbum = (a: AlbumName | null | undefined, b: AlbumName) =>
  !!a && a.artist.toLowerCase() === b.artist.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

interface ReverbSession {
  state: ReverbState;
  dispatch: (action: ReverbAction) => void;
  /** Leave the clip for its album. */
  commit: () => void;
  /**
   * Play a named album, replacing whatever is on. Asked for what is on already, it pauses or resumes:
   * with no `startIndex` the album, else that track of it.
   */
  loadAlbum: (artist: string, album: string, startIndex?: number) => void;
  /** The album being fetched to be played. */
  pending: AlbumName | null;
  /** Repeat the load that ended in `state.error`. */
  retry: () => void;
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
  const [pending, setPending] = useState<AlbumName | null>(null);
  const pendingRef = useRef<AlbumName | null>(null);
  const setLoading = useCallback((album: AlbumName | null) => {
    pendingRef.current = album;
    setPending(album);
  }, []);
  const onReverb = usePathname().startsWith("/reverb");

  const { setCallbacks, clearCallbacks, stop, playAlbumTrack, pause, resume, isPlaying } = engine;

  const end = useCallback(() => {
    ++sessionRef.current;
    setLoading(null);
    stop();
    dispatch({ type: "RESET" });
  }, [stop, setLoading]);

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
      onAlbumTrackChange: (index) => dispatch({ type: "TRACK_CHANGE", index }),
      // A finished album just ends, unless the next is on its way; clips start when asked for
      onAlbumEnd: () => { if (!pendingRef.current) end(); },
    });
    return clearCallbacks;
  }, [setCallbacks, clearCallbacks, end]);

  const commit = useCallback(() => {
    setLoading(null);
    stop();
    directLoadRef.current = null;
    dispatch({ type: "COMMIT" });
  }, [stop, setLoading]);

  const loadAlbum = useCallback((artist: string, album: string, startIndex?: number) => {
    const wanted = { artist, name: album };
    if (state.phase === "album" && sameAlbum(state.album, wanted)) {
      // Back to what is on: whatever else was on its way is no longer wanted
      if (pendingRef.current) {
        ++sessionRef.current;
        setLoading(null);
      }
      if (startIndex !== undefined && startIndex !== state.albumTrackIndex) playAlbumTrack(startIndex);
      else if (isPlaying) pause();
      else resume();
      return;
    }
    if (sameAlbum(pendingRef.current, wanted)) return;

    const session = ++sessionRef.current;
    // An album that is on plays until the new one can, so that there is no silence in between
    const keep = state.phase === "album";
    if (!keep) {
      stop();
      directLoadRef.current = { artist, album, startIndex };
      dispatch({ type: "DIRECT_ALBUM_LOADING" });
    }
    setLoading(wanted);
    const fail = (text: string) => {
      if (keep) toast.error(text, { id: "playback" });
      else dispatch({ type: "ERROR", message: text });
    };
    reverbApi.findAlbum(artist, album).then(
      (found) => {
        if (sessionRef.current !== session) return;
        setLoading(null);
        if (found) dispatch({ type: "DIRECT_ALBUM", album: found, startIndex });
        else fail(`Album "${album}" by "${artist}" not found`);
      },
      (e) => {
        if (sessionRef.current !== session) return;
        setLoading(null);
        fail(message(e, "Failed to load album"));
      },
    );
  }, [stop, playAlbumTrack, pause, resume, isPlaying, setLoading, state.phase, state.album, state.albumTrackIndex]);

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
    if (state.phase === "album" && state.album) engine.playAlbum(state.album.song, state.albumTrackIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.album]);

  const canRetryAlbum = state.currentClip !== null;
  const retry = useCallback(() => {
    const direct = directLoadRef.current;
    if (direct) loadAlbum(direct.artist, direct.album, direct.startIndex);
    else if (canRetryAlbum) commit();
    else dispatch({ type: "RESTART" });
  }, [canRetryAlbum, commit, loadAlbum]);

  const value = useMemo(
    () => ({ state, dispatch, commit, loadAlbum, pending, retry, end }),
    [state, commit, loadAlbum, pending, retry, end],
  );
  return <ReverbSessionContext value={value}>{children}</ReverbSessionContext>;
}

export function useReverbSession(): ReverbSession {
  const ctx = useContext(ReverbSessionContext);
  if (!ctx) throw new Error("useReverbSession must be used within ReverbSessionProvider");
  return ctx;
}
