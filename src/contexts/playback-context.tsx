"use client";

import { createContext, useContext, useRef, useCallback, useEffect, useMemo } from "react";
import { useAudioEngine, type AudioEngineCallbacks } from "@/hooks/use-audio-engine";
import { bufferTrack } from "@/lib/waveform";
import { usePlaybackStore } from "@/stores/playback-store";
import type { Clip, Repeat } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";
import type { Scope } from "@/lib/track-analyser";

const noopCallbacks: AudioEngineCallbacks = {
  onClipEnd: () => {},
  onCrossfadeStart: () => {},
  onAlbumTrackChange: () => {},
  onAlbumEnd: () => {},
};

export interface PlaybackContextValue {
  playClip: (clip: Clip, quick?: boolean) => Promise<void>;
  playAlbum: (songs: SongID3[], startIndex: number, paused?: boolean, repeat?: Repeat) => Promise<void>;
  playAlbumTrack: (index: number) => Promise<void>;
  setQueue: (songs: SongID3[], index: number, repeat: Repeat) => void;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (time: number) => void;
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
  /** The album track that is on, or null. */
  song: SongID3 | null;
  isPlaying: boolean;
  /** Sounding, or about to. */
  wantsPlay: boolean;
  /** Pause was asked for and nothing has asked to play since. */
  pauseRequested: boolean;
  isBuffering: boolean;
  isNormalizing: boolean;
  isStalled: boolean;
  buffered: number;
  nextReady: boolean;
  progress: number;
  position: number;
  albumTrackIndex: number;
  analyserNode: Scope | null;
  normalizationEnabled: boolean;
  setNormalizationEnabled: (enabled: boolean) => void;
  setCallbacks: (cb: AudioEngineCallbacks) => void;
  clearCallbacks: () => void;
}

const PlaybackContext = createContext<PlaybackContextValue | null>(null);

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

  // Clips stop on leaving Reverb, so only albums have a song to show
  const song = engine.nowPlaying?.kind === "track" ? engine.nowPlaying.song : null;
  useEffect(
    () => { usePlaybackStore.setState({ song, isPlaying: engine.isPlaying, wantsPlay: engine.wantsPlay }); },
    [song, engine.isPlaying, engine.wantsPlay],
  );
  useEffect(() => { bufferTrack(song); }, [song]);

  // Memoize stable methods (identity doesn't change between renders)
  const methods = useMemo(() => ({
    playClip: engine.playClip,
    playAlbum: engine.playAlbum,
    playAlbumTrack: engine.playAlbumTrack,
    setQueue: engine.setQueue,
    nextTrack: engine.nextTrack,
    previousTrack: engine.previousTrack,
    seek: engine.seek,
    pause: engine.pause,
    resume: engine.resume,
    stop: engine.stop,
    setNormalizationEnabled: engine.setNormalizationEnabled,
    setCallbacks,
    clearCallbacks,
  }), [engine.playClip, engine.playAlbum, engine.playAlbumTrack, engine.setQueue,
       engine.nextTrack, engine.previousTrack, engine.seek,
       engine.pause, engine.resume, engine.stop, engine.setNormalizationEnabled,
       setCallbacks, clearCallbacks]);

  // Combine stable methods with volatile state
  const value = useMemo<PlaybackContextValue>(() => ({
    ...methods,
    song,
    isPlaying: engine.isPlaying,
    wantsPlay: engine.wantsPlay,
    pauseRequested: engine.pauseRequested,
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
  }), [methods, song, engine.isPlaying, engine.wantsPlay, engine.pauseRequested, engine.isBuffering, engine.isNormalizing,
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
