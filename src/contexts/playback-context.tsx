"use client";

import { createContext, useContext, useRef, useCallback, useEffect, useMemo } from "react";
import { useAudioEngine, type AudioEngineCallbacks } from "@/hooks/use-audio-engine";
import { usePlaybackStore } from "@/stores/playback-store";
import type { Clip } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";

const noopCallbacks: AudioEngineCallbacks = {
  onClipEnd: () => {},
  onCrossfadeStart: () => {},
  onAlbumTrackChange: () => {},
  onAlbumEnd: () => {},
};

export interface PlaybackContextValue {
  playClip: (clip: Clip, quick?: boolean) => Promise<void>;
  playAlbum: (songs: SongID3[], startIndex: number) => Promise<void>;
  playAlbumTrack: (index: number) => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (time: number) => void;
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
  isPlaying: boolean;
  isBuffering: boolean;
  isNormalizing: boolean;
  isStalled: boolean;
  buffered: number;
  nextReady: boolean;
  progress: number;
  position: number;
  albumTrackIndex: number;
  analyserNode: AnalyserNode | null;
  normalizationEnabled: boolean;
  setNormalizationEnabled: (enabled: boolean) => void;
  setCallbacks: (cb: AudioEngineCallbacks) => void;
  clearCallbacks: () => void;
}

const PlaybackContext = createContext<PlaybackContextValue | null>(null);

/** Throttle progress sync to ~4fps instead of ~15fps */
const PROGRESS_SYNC_INTERVAL = 250;

export function PlaybackProvider({ children }: { children: React.ReactNode }) {
  const callbacksRef = useRef<AudioEngineCallbacks>(noopCallbacks);

  const engine = useAudioEngine({
    onClipEnd: (skipped) => callbacksRef.current.onClipEnd(skipped),
    onCrossfadeStart: () => callbacksRef.current.onCrossfadeStart(),
    onAlbumTrackChange: (i) => callbacksRef.current.onAlbumTrackChange(i),
    onAlbumEnd: () => callbacksRef.current.onAlbumEnd(),
  });

  const setCallbacks = useCallback((cb: AudioEngineCallbacks) => {
    callbacksRef.current = cb;
  }, []);

  const clearCallbacks = useCallback(() => {
    callbacksRef.current = noopCallbacks;
  }, []);

  // Register control methods in the Zustand store so mini-player can call them without context
  useEffect(() => {
    usePlaybackStore.getState().setControls({
      pause: engine.pause,
      resume: engine.resume,
      next: engine.nextTrack,
    });
  }, [engine.pause, engine.resume, engine.nextTrack]);

  // Sync state to Zustand (cheap, infrequent changes)
  useEffect(() => { usePlaybackStore.getState().setIsPlaying(engine.isPlaying); }, [engine.isPlaying]);
  useEffect(() => { usePlaybackStore.getState().setIsBuffering(engine.isBuffering); }, [engine.isBuffering]);

  // Here rather than on the Reverb page, which is unmounted while the mini player shows
  useEffect(() => {
    // Clips stop on leaving Reverb, so only albums reach the mini player
    const song = engine.nowPlaying?.kind === "track" ? engine.nowPlaying.song : null;
    usePlaybackStore.getState().setTrack(song && { title: song.title, artist: song.artist, coverArt: song.coverArt });
  }, [engine.nowPlaying]);

  // Throttle progress sync — mini-player progress bar uses CSS transition anyway
  const lastSyncRef = useRef(0);
  useEffect(() => {
    const now = Date.now();
    if (now - lastSyncRef.current < PROGRESS_SYNC_INTERVAL) return;
    lastSyncRef.current = now;
    usePlaybackStore.getState().setProgress(engine.progress);
  }, [engine.progress]);

  // Memoize stable methods (identity doesn't change between renders)
  const methods = useMemo(() => ({
    playClip: engine.playClip,
    playAlbum: engine.playAlbum,
    playAlbumTrack: engine.playAlbumTrack,
    nextTrack: engine.nextTrack,
    previousTrack: engine.previousTrack,
    seek: engine.seek,
    pause: engine.pause,
    resume: engine.resume,
    stop: engine.stop,
    setNormalizationEnabled: engine.setNormalizationEnabled,
    setCallbacks,
    clearCallbacks,
  }), [engine.playClip, engine.playAlbum, engine.playAlbumTrack,
       engine.nextTrack, engine.previousTrack, engine.seek,
       engine.pause, engine.resume, engine.stop, engine.setNormalizationEnabled,
       setCallbacks, clearCallbacks]);

  // Combine stable methods with volatile state
  const value = useMemo<PlaybackContextValue>(() => ({
    ...methods,
    isPlaying: engine.isPlaying,
    isBuffering: engine.isBuffering,
    isNormalizing: engine.isNormalizing,
    isStalled: engine.isStalled,
    buffered: engine.buffered,
    nextReady: engine.nextReady,
    progress: engine.progress,
    position: engine.position,
    albumTrackIndex: engine.albumTrackIndex,
    analyserNode: engine.analyserNode,
    normalizationEnabled: engine.normalizationEnabled,
  }), [methods, engine.isPlaying, engine.isBuffering, engine.isNormalizing,
       engine.isStalled, engine.buffered, engine.nextReady,
       engine.progress, engine.position, engine.albumTrackIndex, engine.analyserNode,
       engine.normalizationEnabled]);

  return (
    <PlaybackContext value={value}>
      {children}
    </PlaybackContext>
  );
}

export function usePlayback(): PlaybackContextValue {
  const ctx = useContext(PlaybackContext);
  if (!ctx) throw new Error("usePlayback must be used within PlaybackProvider");
  return ctx;
}
