"use client";

import { useRef, useCallback, useState, useEffect } from "react";
import { toast } from "sonner";
import type { Clip } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";
import { reverbApi } from "@/lib/reverb-api";
import { useSettingsStore } from "@/stores/settings-store";
import { releaseBlobSrc } from "@/lib/blob-src";
import { computeGainFromBuffer, fetchAudioBuffer, normCacheKey } from "@/lib/normalize";

export interface AudioEngineCallbacks {
  onClipEnd: () => void;
  onCrossfadeStart: () => void;
  onAlbumTrackChange: (index: number) => void;
  onAlbumEnd: () => void;
}

const TAPER_MS = 400;
const CROSSFADE_S = 2;

const LOAD_TIMEOUT_MS = 8_000;
/** Stop skipping ahead after this many tracks in a row fail to load. */
const MAX_LOAD_ERRORS = 3;
const LOAD_ERRORS_MESSAGE = "Playback stopped: audio failed to load";

/** Wait for audio element to load metadata, with timeout and error handling. */
function waitForLoad(el: HTMLAudioElement, url: string, timeoutMs = LOAD_TIMEOUT_MS): Promise<void> {
  el.pause();
  releaseBlobSrc(el);
  el.removeAttribute("src");
  el.load();

  return new Promise<void>((resolve) => setTimeout(resolve, 0))
    .then(() => new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        el.removeEventListener("canplay", onLoad);
        el.removeEventListener("error", onError);
      };
      const onLoad = () => { cleanup(); resolve(); };
      const onError = () => {
        cleanup();
        const msg = el.error?.message ?? "unknown";
        reject(new Error(`Audio load failed (code=${el.error?.code}): ${msg}`));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Audio load timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      el.addEventListener("canplay", onLoad, { once: true });
      el.addEventListener("error", onError, { once: true });
      el.src = url;
      el.load();
    }));
}

/** Result of loadTrack: "ok" to proceed, "stale" if superseded, "error" on failure. */
type LoadResult = "ok" | "stale" | "error";

export function useAudioEngine(callbacks: AudioEngineCallbacks) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const audioA = useRef<HTMLAudioElement | null>(null);
  const audioB = useRef<HTMLAudioElement | null>(null);
  const activeRef = useRef<"a" | "b">("a");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceARef = useRef<MediaElementAudioSourceNode | null>(null);
  const sourceBRef = useRef<MediaElementAudioSourceNode | null>(null);
  const gainARef = useRef<GainNode | null>(null);
  const gainBRef = useRef<GainNode | null>(null);
  const normGainARef = useRef<GainNode | null>(null);
  const normGainBRef = useRef<GainNode | null>(null);

  const crossfadeFiredRef = useRef(false);
  const crossfadingRef = useRef(false);

  const clipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const taperTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clipRef = useRef<Clip | null>(null);
  const albumSongsRef = useRef<SongID3[]>([]);
  const albumIndexRef = useRef(0);
  const modeRef = useRef<"clip" | "album" | "idle">("idle");
  const loadGenRef = useRef(0);
  /** Generation whose audio is still being fetched, or -1. */
  const loadingRef = useRef(-1);
  const loadErrorsRef = useRef(0);
  const prebufferRef = useRef<{ index: number; gainValue: number } | null>(null);
  const prebufferGenRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [position, setPosition] = useState(0);
  const [albumTrackIndex, setAlbumTrackIndex] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isNormalizing, setIsNormalizing] = useState(false);
  const normalizationEnabled = useSettingsStore((s) => s.normalizationEnabled);
  const normalizationRef = useRef(normalizationEnabled);
  normalizationRef.current = normalizationEnabled;

  const setNormalizationEnabled = useCallback((enabled: boolean) => {
    useSettingsStore.getState().set("normalizationEnabled", enabled);
    if (!enabled) {
      const ctx = audioCtxRef.current;
      if (ctx) {
        const now = ctx.currentTime;
        for (const ref of [normGainARef, normGainBRef]) {
          if (ref.current) {
            ref.current.gain.cancelScheduledValues(now);
            ref.current.gain.setValueAtTime(1, now);
          }
        }
      }
    }
  }, []);

  const progressRafRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const acquireWakeLock = useCallback(async () => {
    if (wakeLockRef.current || !("wakeLock" in navigator)) return;
    try {
      wakeLockRef.current = await navigator.wakeLock.request("screen");
      wakeLockRef.current.addEventListener("release", () => { wakeLockRef.current = null; });
    } catch { /* user denied or not supported */ }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release();
    wakeLockRef.current = null;
  }, []);

  useEffect(() => {
    const a = new Audio();
    const b = new Audio();
    a.preload = "none";
    b.preload = "none";
    audioA.current = a;
    audioB.current = b;

    return () => {
      a.pause();
      b.pause();
      releaseBlobSrc(a);
      releaseBlobSrc(b);
      a.src = "";
      b.src = "";
      if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
      if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
      if (progressRafRef.current) cancelAnimationFrame(progressRafRef.current);
      audioCtxRef.current?.close();
      releaseWakeLock();
    };
  }, [releaseWakeLock]);

  useEffect(() => {
    if (isPlaying) acquireWakeLock();
    else releaseWakeLock();
  }, [isPlaying, acquireWakeLock, releaseWakeLock]);

  const ensureAudioContext = useCallback(() => {
    if (audioCtxRef.current) return;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.connect(ctx.destination);

    const gainA = ctx.createGain();
    const gainB = ctx.createGain();
    const normGainA = ctx.createGain();
    const normGainB = ctx.createGain();

    gainARef.current = gainA;
    gainBRef.current = gainB;
    normGainARef.current = normGainA;
    normGainBRef.current = normGainB;
    gainA.gain.value = 1;
    gainB.gain.value = 0;
    normGainA.gain.value = 1;
    normGainB.gain.value = 1;

    normGainA.connect(gainA);
    normGainB.connect(gainB);
    gainA.connect(analyser);
    gainB.connect(analyser);

    if (audioA.current && !sourceARef.current) {
      sourceARef.current = ctx.createMediaElementSource(audioA.current);
      sourceARef.current.connect(normGainA);
    }
    if (audioB.current && !sourceBRef.current) {
      sourceBRef.current = ctx.createMediaElementSource(audioB.current);
      sourceBRef.current.connect(normGainB);
    }

    audioCtxRef.current = ctx;
    analyserRef.current = analyser;
    setAnalyserNode(analyser);
  }, []);

  const getActive = useCallback(
    () => (activeRef.current === "a" ? audioA.current : audioB.current),
    [],
  );
  const getInactive = useCallback(
    () => (activeRef.current === "a" ? audioB.current : audioA.current),
    [],
  );
  const getActiveGain = useCallback(
    () => (activeRef.current === "a" ? gainARef.current : gainBRef.current),
    [],
  );
  const getActiveNormGain = useCallback(
    () => (activeRef.current === "a" ? normGainARef.current : normGainBRef.current),
    [],
  );
  const resetGains = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const ref of [gainARef, gainBRef]) {
      if (ref.current) {
        ref.current.gain.cancelScheduledValues(now);
      }
    }
    const aGain = activeRef.current === "a" ? gainARef.current : gainBRef.current;
    const bGain = activeRef.current === "a" ? gainBRef.current : gainARef.current;
    if (aGain) aGain.gain.value = 1;
    if (bGain) bGain.gain.value = 0;
  }, []);

  const applyNormGain = useCallback(async (cacheKey: string, buffer: ArrayBuffer): Promise<void> => {
    if (!normalizationRef.current) return;
    const gain = await computeGainFromBuffer(cacheKey, buffer);
    const normGain = getActiveNormGain();
    if (normGain) normGain.gain.value = gain;
  }, [getActiveNormGain]);

  const frameCount = useRef(0);

  const startProgressTracking = useCallback(() => {
    if (progressRafRef.current) cancelAnimationFrame(progressRafRef.current);
    frameCount.current = 0;

    const tick = () => {
      const el = getActive();
      if (!el) return;

      if (modeRef.current === "clip" && clipRef.current) {
        const clip = clipRef.current;
        const elapsed = el.currentTime;

        if (elapsed >= clip.duration) {
          stopProgressTracking();
          setIsPlaying(false);
          cbRef.current.onClipEnd();
          return;
        }

        if (
          !crossfadeFiredRef.current &&
          clip.duration > CROSSFADE_S * 2 &&
          elapsed >= clip.duration - CROSSFADE_S
        ) {
          crossfadeFiredRef.current = true;
          cbRef.current.onCrossfadeStart();
        }

        if (++frameCount.current % 4 === 0) {
          setProgress(Math.min(1, Math.max(0, elapsed / clip.duration)));
        }
      } else if (modeRef.current === "album") {
        const dur = el.duration;

        if (++frameCount.current % 4 === 0) {
          setPosition(el.currentTime);
          if (dur && isFinite(dur)) setProgress(el.currentTime / dur);
        }
      }

      progressRafRef.current = requestAnimationFrame(tick);
    };

    progressRafRef.current = requestAnimationFrame(tick);
  }, [getActive]);

  const stopProgressTracking = useCallback(() => {
    if (progressRafRef.current) {
      cancelAnimationFrame(progressRafRef.current);
      progressRafRef.current = null;
    }
  }, []);

  /**
   * Shared fetch → normalize → load pipeline.
   * Returns "ok" if the element is ready to play, "stale" if superseded by
   * a newer load, or "error" if fetch/decode/load failed.
   */
  const loadTrack = useCallback(
    async (el: HTMLAudioElement, streamUrl: string, normKey: string, gen: number): Promise<LoadResult> => {
      const normGainNode = getActiveNormGain();
      if (normGainNode) normGainNode.gain.value = 1;

      setIsBuffering(true);
      loadingRef.current = gen;

      let blobUrl: string;
      try {
        const { buffer, blobUrl: url } = await fetchAudioBuffer(streamUrl);
        blobUrl = url;
        if (loadGenRef.current !== gen) { URL.revokeObjectURL(url); return "stale"; }
        setIsBuffering(false);

        setIsNormalizing(true);
        await applyNormGain(normKey, buffer);
        setIsNormalizing(false);
        if (loadGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return "stale"; }
      } catch {
        setIsBuffering(false);
        setIsNormalizing(false);
        if (loadGenRef.current !== gen) return "stale";
        loadingRef.current = -1;
        return "error";
      }

      try {
        await waitForLoad(el, blobUrl);
      } catch {
        URL.revokeObjectURL(blobUrl);
        if (loadGenRef.current !== gen) return "stale";
        loadingRef.current = -1;
        return "error";
      }
      if (loadGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return "stale"; }

      loadingRef.current = -1;
      loadErrorsRef.current = 0;
      return "ok";
    },
    [getActiveNormGain, applyNormGain],
  );

  const playClip = useCallback(
    async (clip: Clip) => {
      ensureAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        await audioCtxRef.current.resume();
      }

      const ctx = audioCtxRef.current!;
      const wasPlaying = modeRef.current === "clip";
      const useClipCrossfade = wasPlaying && clip.duration > CROSSFADE_S * 2;
      const taperMs = useClipCrossfade ? CROSSFADE_S * 1000 : TAPER_MS;

      // Taper out old clip if one was playing
      if (wasPlaying) {
        const oldGain = getActiveGain();
        if (oldGain) {
          const now = ctx.currentTime;
          oldGain.gain.cancelScheduledValues(now);
          oldGain.gain.setValueAtTime(oldGain.gain.value, now);
          oldGain.gain.exponentialRampToValueAtTime(0.001, now + taperMs / 1000);
        }
        const oldEl = getActive();
        if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
        taperTimerRef.current = setTimeout(() => {
          oldEl?.pause();
          crossfadingRef.current = false;
        }, taperMs);

        if (useClipCrossfade) crossfadingRef.current = true;
      }

      // Swap to the other element
      activeRef.current = activeRef.current === "a" ? "b" : "a";

      modeRef.current = "clip";
      prebufferRef.current = null;
      ++prebufferGenRef.current;
      clipRef.current = clip;
      crossfadeFiredRef.current = false;
      if (clipTimerRef.current) clearTimeout(clipTimerRef.current);

      const gen = ++loadGenRef.current;
      const streamUrl = reverbApi.streamUrl(clip.song.id, clip.seekOffset, clip.duration);
      const el = getActive()!;
      const inGain = getActiveGain();

      const isClip = streamUrl.includes("startTime");
      const result = await loadTrack(el, streamUrl, normCacheKey(clip.song.id, isClip), gen);
      if (result === "stale") return;
      if (result === "error") {
        if (++loadErrorsRef.current < MAX_LOAD_ERRORS) cbRef.current.onClipEnd();
        else {
          setIsPlaying(false);
          toast.error(LOAD_ERRORS_MESSAGE);
        }
        return;
      }

      // Taper in
      if (inGain) {
        const now = ctx.currentTime;
        inGain.gain.cancelScheduledValues(now);
        inGain.gain.setValueAtTime(0.001, now);
        inGain.gain.exponentialRampToValueAtTime(1, now + taperMs / 1000);
      }

      await el.play();
      setIsPlaying(true);
      setProgress(0);
      startProgressTracking();

      // Fallback timer for background tabs
      clipTimerRef.current = setTimeout(() => {
        if (modeRef.current === "clip") {
          stopProgressTracking();
          setIsPlaying(false);
          cbRef.current.onClipEnd();
        }
      }, clip.duration * 1000 + 500);

      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: "Discovering...",
          artist: "Reverb",
        });
        navigator.mediaSession.setActionHandler("play", () => resume());
        navigator.mediaSession.setActionHandler("pause", () => pause());
        navigator.mediaSession.setActionHandler("nexttrack", () => cbRef.current.onClipEnd());
        navigator.mediaSession.setActionHandler("previoustrack", null);
      }
    },
    [ensureAudioContext, getActive, getActiveGain, loadTrack, startProgressTracking, stopProgressTracking],
  );

  /** Prebuffer the next album track on the inactive audio element. */
  const prebufferNext = useCallback(async () => {
    const nextIdx = albumIndexRef.current + 1;
    if (nextIdx >= albumSongsRef.current.length) return;

    const gen = ++prebufferGenRef.current;
    const song = albumSongsRef.current[nextIdx];
    const el = getInactive()!;

    try {
      const { buffer, blobUrl } = await fetchAudioBuffer(reverbApi.streamUrl(song.id));
      if (prebufferGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return; }

      const gainValue = normalizationRef.current
        ? await computeGainFromBuffer(normCacheKey(song.id, false), buffer)
        : 1;
      if (prebufferGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return; }

      await waitForLoad(el, blobUrl);
      if (prebufferGenRef.current !== gen) return;

      prebufferRef.current = { index: nextIdx, gainValue };
    } catch {
      // Prebuffer failed — will load on demand when track is requested
    }
  }, [getInactive]);

  const playAlbumTrack = useCallback(
    async (index: number) => {
      if (modeRef.current !== "album") return;
      if (index >= albumSongsRef.current.length) {
        setIsPlaying(false);
        stopProgressTracking();
        cbRef.current.onAlbumEnd();
        return;
      }

      const gen = ++loadGenRef.current;
      ++prebufferGenRef.current; // cancel in-flight prebuffer

      // The old track's position must not be read as the new one's while it loads
      stopProgressTracking();
      setProgress(0);
      setPosition(0);

      albumIndexRef.current = index;
      setAlbumTrackIndex(index);
      cbRef.current.onAlbumTrackChange(index);

      const song = albumSongsRef.current[index];
      const prebuffered = prebufferRef.current;
      prebufferRef.current = null;

      const setOnEnded = (el: HTMLAudioElement) => {
        el.onended = () => playAlbumTrack(albumIndexRef.current + 1);
      };

      if (prebuffered && prebuffered.index === index) {
        // Track is prebuffered on the inactive element — swap and play instantly
        const oldEl = getActive()!;
        oldEl.pause();
        activeRef.current = activeRef.current === "a" ? "b" : "a";
        resetGains();

        const el = getActive()!;
        const normGain = getActiveNormGain();
        if (normGain) normGain.gain.value = normalizationRef.current ? prebuffered.gainValue : 1;

        setOnEnded(el);
        await el.play();
        setIsPlaying(true);
        startProgressTracking();
      } else {
        // Not prebuffered — stop current immediately, load on current element
        const el = getActive()!;
        el.pause();
        setIsPlaying(false);

        setOnEnded(el);

        const result = await loadTrack(el, reverbApi.streamUrl(song.id), normCacheKey(song.id, false), gen);
        if (result === "stale") return;
        if (result === "error") {
          if (++loadErrorsRef.current < MAX_LOAD_ERRORS) playAlbumTrack(index + 1);
          else toast.error(LOAD_ERRORS_MESSAGE);
          return;
        }

        await el.play();
        setIsPlaying(true);
        startProgressTracking();
      }

      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: song.title,
          artist: song.artist,
          album: song.album,
        });
        navigator.mediaSession.setActionHandler("play", () => resume());
        navigator.mediaSession.setActionHandler("pause", () => pause());
        navigator.mediaSession.setActionHandler("nexttrack", () =>
          playAlbumTrack(albumIndexRef.current + 1),
        );
        navigator.mediaSession.setActionHandler("previoustrack", () =>
          playAlbumTrack(Math.max(0, albumIndexRef.current - 1)),
        );
      }

      prebufferNext();
    },
    [getActive, getActiveNormGain, resetGains, loadTrack, startProgressTracking, stopProgressTracking, prebufferNext],
  );

  const playAlbum = useCallback(
    async (songs: SongID3[], startIndex: number) => {
      ensureAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        await audioCtxRef.current.resume();
      }

      if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
      if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
      getInactive()?.pause();

      modeRef.current = "album";
      albumSongsRef.current = songs;
      resetGains();

      await playAlbumTrack(startIndex);
    },
    [ensureAudioContext, getInactive, resetGains, playAlbumTrack],
  );

  const pause = useCallback(() => {
    getActive()?.pause();
    setIsPlaying(false);
    stopProgressTracking();
  }, [getActive, stopProgressTracking]);

  const resume = useCallback(async () => {
    const el = getActive();
    // While loading, the element still holds the previous track
    if (!el || loadingRef.current === loadGenRef.current) return;
    if (audioCtxRef.current?.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    await el.play();
    setIsPlaying(true);
    startProgressTracking();
  }, [getActive, startProgressTracking]);

  const stop = useCallback(() => {
    loadErrorsRef.current = 0;
    ++loadGenRef.current; // a load still in flight must not start playing
    setIsBuffering(false);
    setIsNormalizing(false);
    const a = audioA.current;
    const b = audioB.current;
    a?.pause();
    b?.pause();
    if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
    if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
    stopProgressTracking();
    resetGains();
    crossfadingRef.current = false;
    prebufferRef.current = null;
    ++prebufferGenRef.current;
    modeRef.current = "idle";
    setIsPlaying(false);
    setProgress(0);
    setPosition(0);
  }, [stopProgressTracking, resetGains]);

  return {
    playClip,
    playAlbum,
    playAlbumTrack,
    pause,
    resume,
    stop,
    isPlaying,
    isBuffering,
    isNormalizing,
    progress,
    position,
    albumTrackIndex,
    analyserNode,
    normalizationEnabled,
    setNormalizationEnabled,
  };
}
