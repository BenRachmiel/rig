"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { usePathname } from "next/navigation";
import { reverbReducer, initialState, type ReverbAction, type ReverbState } from "@/app/reverb/reducer";
import { usePlayback } from "@/contexts/playback-context";
import { reverbApi } from "@/lib/reverb-api";

interface ReverbSession {
  state: ReverbState;
  dispatch: (action: ReverbAction) => void;
  /** Leave the clip for its album. */
  commit: () => void;
  /** Play a named album, replacing whatever is on. */
  loadAlbum: (artist: string, album: string, startIndex: number) => void;
  /** Stop and forget the session. */
  end: () => void;
}

const ReverbSessionContext = createContext<ReverbSession | null>(null);

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** The clip queue and album choice. Above the pages, so an album carries on as the user moves about. */
export function ReverbSessionProvider({ children }: { children: React.ReactNode }) {
  const engine = usePlayback();
  const [state, dispatch] = useReducer(reverbReducer, initialState);
  const fetchingRef = useRef(false);
  /** Bumped when the session is replaced, so that late responses are dropped. */
  const sessionRef = useRef(0);
  const directLoadRef = useRef(false);
  const onReverb = usePathname().startsWith("/reverb");
  const onReverbRef = useRef(onReverb);
  useEffect(() => { onReverbRef.current = onReverb; }, [onReverb]);

  const { setCallbacks, clearCallbacks, stop } = engine;

  const end = useCallback(() => {
    ++sessionRef.current;
    stop();
    dispatch({ type: "RESET" });
  }, [stop]);

  // Clips are auditions, heard on the Reverb screen only. An album that was chosen carries on.
  useEffect(() => {
    if (!onReverb && (state.phase === "clip" || state.phase === "loading")) end();
  }, [onReverb, state.phase, end]);

  useEffect(() => {
    setCallbacks({
      onClipEnd: () => dispatch({ type: "SKIP" }),
      onCrossfadeStart: () => dispatch({ type: "SKIP" }),
      onAlbumTrackChange: (index) => dispatch({ type: "TRACK_CHANGE", index }),
      onAlbumEnd: () => {
        // Blind clips must not start by themselves while the user is elsewhere
        if (!onReverbRef.current) return end();
        stop();
        dispatch({ type: "ALBUM_FINISHED" });
      },
    });
    return clearCallbacks;
  }, [setCallbacks, clearCallbacks, stop, end]);

  const commit = useCallback(() => {
    stop();
    directLoadRef.current = false;
    dispatch({ type: "COMMIT" });
  }, [stop]);

  const loadAlbum = useCallback((artist: string, album: string, startIndex: number) => {
    const session = ++sessionRef.current;
    stop();
    directLoadRef.current = true;
    dispatch({ type: "DIRECT_ALBUM_LOADING" });
    reverbApi.searchAlbum(artist, album).then(
      (found) => {
        if (sessionRef.current !== session) return;
        if (found) dispatch({ type: "DIRECT_ALBUM", album: found, startIndex });
        else dispatch({ type: "ERROR", message: `Album "${album}" by "${artist}" not found` });
      },
      (e) => {
        if (sessionRef.current === session) dispatch({ type: "ERROR", message: message(e, "Search failed") });
      },
    );
  }, [stop]);

  const fetchPool = useCallback(async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    const session = sessionRef.current;
    try {
      const songs = await reverbApi.getRandomSongs(20);
      if (sessionRef.current === session) dispatch({ type: "POOL_LOADED", songs });
    } catch (e) {
      if (sessionRef.current === session) dispatch({ type: "ERROR", message: message(e, "Failed to fetch songs") });
    } finally {
      fetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (state.phase === "loading") fetchPool();
  }, [state.phase, fetchPool]);

  useEffect(() => {
    if (state.needsRefill) fetchPool();
  }, [state.needsRefill, fetchPool]);

  useEffect(() => {
    if (state.phase === "clip" && state.currentClip) engine.playClip(state.currentClip);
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

  const value = useMemo(() => ({ state, dispatch, commit, loadAlbum, end }), [state, commit, loadAlbum, end]);
  return <ReverbSessionContext value={value}>{children}</ReverbSessionContext>;
}

export function useReverbSession(): ReverbSession {
  const ctx = useContext(ReverbSessionContext);
  if (!ctx) throw new Error("useReverbSession must be used within ReverbSessionProvider");
  return ctx;
}
