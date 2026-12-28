"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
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
  const directLoadRef = useRef<{ artist: string; album: string; startIndex: number } | null>(null);
  const onReverb = usePathname().startsWith("/reverb");

  const { setCallbacks, clearCallbacks, stop, playAlbumTrack } = engine;

  const end = useCallback(() => {
    ++sessionRef.current;
    stop();
    dispatch({ type: "RESET" });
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
      onAlbumTrackChange: (index) => dispatch({ type: "TRACK_CHANGE", index }),
      // A finished album just ends; clips start when asked for
      onAlbumEnd: end,
    });
    return clearCallbacks;
  }, [setCallbacks, clearCallbacks, end]);

  const commit = useCallback(() => {
    stop();
    directLoadRef.current = null;
    dispatch({ type: "COMMIT" });
  }, [stop]);

  const loadAlbum = useCallback((artist: string, album: string, startIndex: number) => {
    // Another track of the album that is on needs no reload
    if (state.phase === "album" && state.album?.artist === artist && state.album.name === album) {
      playAlbumTrack(startIndex);
      return;
    }
    const session = ++sessionRef.current;
    stop();
    directLoadRef.current = { artist, album, startIndex };
    dispatch({ type: "DIRECT_ALBUM_LOADING" });
    reverbApi.findAlbum(artist, album).then(
      (found) => {
        if (sessionRef.current !== session) return;
        if (found) dispatch({ type: "DIRECT_ALBUM", album: found, startIndex });
        else dispatch({ type: "ERROR", message: `Album "${album}" by "${artist}" not found` });
      },
      (e) => {
        if (sessionRef.current === session) dispatch({ type: "ERROR", message: message(e, "Failed to load album") });
      },
    );
  }, [stop, playAlbumTrack, state.phase, state.album]);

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

  const value = useMemo(() => ({ state, dispatch, commit, loadAlbum, retry, end }), [state, commit, loadAlbum, retry, end]);
  return <ReverbSessionContext value={value}>{children}</ReverbSessionContext>;
}

export function useReverbSession(): ReverbSession {
  const ctx = useContext(ReverbSessionContext);
  if (!ctx) throw new Error("useReverbSession must be used within ReverbSessionProvider");
  return ctx;
}
