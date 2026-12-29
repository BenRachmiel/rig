"use client";

import { useRef, useCallback, useState, useEffect } from "react";
import { toast } from "sonner";
import type { Clip, Repeat } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";
import { reverbApi } from "@/lib/reverb-api";
import { useSettingsStore } from "@/stores/settings-store";
import { releaseBlobSrc } from "@/lib/blob-src";
import { createListenTracker } from "@/lib/listen-tracker";
import { queueScrobble, flushScrobbles } from "@/lib/scrobble-queue";
import { clearPositionState, updatePositionState, useMediaSession, type NowPlaying } from "@/hooks/use-media-session";
import { createTrackAnalyser, keepSamples, type Scope } from "@/lib/track-analyser";
import { maxWaveformSeconds, providePeaks, readTrack } from "@/lib/waveform";
import { computeGainFromBuffer, fetchAudioBuffer, gainFromReplayGain, getStoredGain, measureGain, normCacheKey } from "@/lib/normalize";

export interface AudioEngineCallbacks {
  /** The clip is over; `skipped` when the listener cut it short. */
  onClipEnd: (skipped: boolean) => void;
  onCrossfadeStart: () => void;
  onAlbumTrackChange: (index: number) => void;
  onAlbumEnd: () => void;
}

const TAPER_MS = 400;
const CROSSFADE_S = 2;
/**
 * The next album track starts this long before the current one ends. Android 17 mutes a browser that
 * falls silent in the background and then starts again, so there must be no moment between tracks.
 * Just over the longest interval between `timeupdate` events.
 */
const HANDOVER_S = 0.35;
/** Past this point "previous" restarts the track instead of leaving it. */
const RESTART_AFTER_S = 3;
/** Time constant for easing into a gain measured after playback started. */
const LATE_GAIN_TC_S = 0.5;

const LOAD_TIMEOUT_MS = 8_000;
/** Stop skipping ahead after this many tracks in a row fail to load. */
const MAX_LOAD_ERRORS = 3;
const LOAD_ERRORS_MESSAGE = "Playback stopped: audio failed to load";

/** Seconds of the element buffered contiguously from its playhead. */
function bufferedEnd(el: HTMLAudioElement): number {
  const { buffered, currentTime } = el;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.5 && buffered.end(i) >= currentTime) return buffered.end(i);
  }
  return 0;
}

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

const isSounding = (el: HTMLAudioElement) => !el.paused && !el.ended;

/** Resolves once the element has stopped, whether it ran out or was paused. */
function whenSilent(el: HTMLAudioElement): Promise<void> {
  if (!isSounding(el)) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { el.removeEventListener("ended", done); el.removeEventListener("pause", done); resolve(); };
    el.addEventListener("ended", done);
    el.addEventListener("pause", done);
  });
}

/**
 * Start playback; false if a newer load replaced the source first. That rejection (AbortError)
 * is routine while skipping, now that play() waits on the network.
 */
async function startPlaying(el: HTMLAudioElement): Promise<boolean> {
  try {
    await el.play();
    return true;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return false;
    throw e;
  }
}

/** Result of loadTrack: "ok" to proceed, "stale" if superseded, "error" on failure. */
type LoadResult = "ok" | "stale" | "error";

const warnScrobble = (e: unknown) => console.warn("scrobble failed, will retry", e);

export function useAudioEngine(callbacks: AudioEngineCallbacks) {
  const cbRef = useRef(callbacks);
  useEffect(() => { cbRef.current = callbacks; });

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

  /** Full-track playback only: clips are previews, not listens. */
  const listensRef = useRef(createListenTracker((songId, startedAt) => {
    queueScrobble(songId, startedAt).catch(warnScrobble);
  }));

  // Listens left over from a dropped connection or a closed app
  useEffect(() => {
    const flush = () => { flushScrobbles().catch(warnScrobble); };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  const crossfadeFiredRef = useRef(false);

  const taperTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clipRef = useRef<Clip | null>(null);
  const albumSongsRef = useRef<SongID3[]>([]);
  const albumIndexRef = useRef(0);
  const repeatRef = useRef<Repeat>("off");
  /** The track after this one: when it ends by itself, or when the listener asks for the next. */
  const nextIndex = useCallback((asked = false) => {
    if (repeatRef.current === "one" && !asked) return albumIndexRef.current;
    const next = albumIndexRef.current + 1;
    return repeatRef.current !== "off" && next >= albumSongsRef.current.length ? 0 : next;
  }, []);
  const modeRef = useRef<"clip" | "album" | "idle">("idle");
  const loadGenRef = useRef(0);
  /** Generation whose audio is still being fetched, or -1. */
  const loadingRef = useRef(-1);
  const loadErrorsRef = useRef(0);
  /** Pause was asked for while a load was in flight, so it must not start when it lands. */
  const pauseRequestedRef = useRef(false);
  const [pauseRequested, setPauseRequested] = useState(false);
  const requestPause = useCallback((paused: boolean) => {
    pauseRequestedRef.current = paused;
    setPauseRequested(paused);
  }, []);
  /** gainValue is null when the next track's gain is still unknown. */
  const prebufferRef = useRef<{ index: number; gainValue: number | null } | null>(null);
  const prebufferGenRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [progress, setProgress] = useState(0);
  const [position, setPosition] = useState(0);
  const [albumTrackIndex, setAlbumTrackIndex] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<Scope | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isNormalizing, setIsNormalizing] = useState(false);
  /** Playback ran dry mid-track and is waiting on the network. */
  const [isStalled, setIsStalled] = useState(false);
  /** Fraction (0–1) of the current track or clip downloaded from the start of the playhead's range. */
  const [buffered, setBuffered] = useState(0);
  /** The next album track is loaded and will start without a wait. */
  const [nextReady, setNextReady] = useState(false);
  const normalizationEnabled = useSettingsStore((s) => s.normalizationEnabled);
  const normalizationRef = useRef(normalizationEnabled);
  useEffect(() => { normalizationRef.current = normalizationEnabled; }, [normalizationEnabled]);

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

  /** Start the next clip while this one fades out. */
  const crossfadeIfDue = useCallback((el: HTMLAudioElement) => {
    const clip = clipRef.current;
    if (modeRef.current !== "clip" || !clip || crossfadeFiredRef.current) return;
    if (loadingRef.current === loadGenRef.current) return; // the element still holds the previous clip
    if (clip.duration > CROSSFADE_S * 2 && el.currentTime >= clip.duration - CROSSFADE_S) {
      crossfadeFiredRef.current = true;
      cbRef.current.onCrossfadeStart();
    }
  }, []);

  /** For playAlbumTrack to be called from handlers that outlive the render. */
  const playTrackRef = useRef<(index: number) => Promise<void>>(async () => {});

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
    // Streamed straight from the server, so let the browser buffer ahead
    a.preload = "auto";
    b.preload = "auto";
    audioA.current = a;
    audioB.current = b;

    // Only the active element's buffering is of interest
    const isActive = (el: HTMLAudioElement) => (activeRef.current === "a" ? a : b) === el;
    const cleanups = [a, b].map((el) => {
      const onProgress = () => {
        if (!isActive(el)) return;
        if (modeRef.current === "album") {
          listensRef.current.tick(el.currentTime);
          const next = nextIndex();
          if (isSounding(el) && prebufferRef.current?.index === next && el.duration - el.currentTime <= HANDOVER_S) {
            playTrackRef.current(next);
            return;
          }
        }
        // The frame loop stops with the screen off; timeupdate keeps the crossfade going
        else if (!el.paused) crossfadeIfDue(el);
        const total = modeRef.current === "clip" && clipRef.current ? clipRef.current.duration : el.duration;
        if (!total || !isFinite(total)) return;
        const next = Math.min(1, bufferedEnd(el) / total);
        // Skip sub-percent changes: progress events fire often on a slow link
        setBuffered((prev) => (Math.abs(prev - next) < 0.01 && next < 1 ? prev : next));
      };
      const onWaiting = () => { if (isActive(el) && !el.paused) setIsStalled(true); };
      const onResume = () => { if (isActive(el)) setIsStalled(false); };
      // The system can pause or resume on its own: headphones unplugged, a phone call
      const onPause = () => { if (isActive(el) && el.paused && !el.ended) setIsPlaying(false); };
      const onPlaying = () => {
        if (!isActive(el)) return;
        // An interruption can leave the context suspended, which would play silence
        if (audioCtxRef.current?.state === "suspended") audioCtxRef.current.resume();
        setIsPlaying(true);
      };
      const onPosition = () => {
        if (isActive(el)) updatePositionState(el, modeRef.current === "clip" ? clipRef.current?.duration : undefined);
      };
      // Load failures are handled where the load is awaited; this is a stream dying part way
      const onError = () => {
        if (!isActive(el) || modeRef.current === "idle" || loadingRef.current === loadGenRef.current) return;
        setIsPlaying(false);
        setIsStalled(false);
        toast.error("Playback interrupted. Press play to retry.", { id: "playback" });
      };
      el.addEventListener("error", onError);
      const positionEvents = ["durationchange", "playing", "pause", "seeked", "ratechange"];
      el.addEventListener("pause", onPause);
      el.addEventListener("playing", onPlaying);
      for (const ev of positionEvents) el.addEventListener(ev, onPosition);
      el.addEventListener("progress", onProgress);
      el.addEventListener("timeupdate", onProgress);
      el.addEventListener("waiting", onWaiting);
      for (const ev of ["playing", "canplay", "pause", "emptied"]) el.addEventListener(ev, onResume);
      return () => {
        el.removeEventListener("progress", onProgress);
        el.removeEventListener("timeupdate", onProgress);
        el.removeEventListener("waiting", onWaiting);
        el.removeEventListener("pause", onPause);
        el.removeEventListener("error", onError);
        el.removeEventListener("playing", onPlaying);
        for (const ev of positionEvents) el.removeEventListener(ev, onPosition);
        for (const ev of ["playing", "canplay", "pause", "emptied"]) el.removeEventListener(ev, onResume);
      };
    });

    return () => {
      cleanups.forEach((c) => c());
      a.pause();
      b.pause();
      releaseBlobSrc(a);
      releaseBlobSrc(b);
      a.src = "";
      b.src = "";
      if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
      if (progressRafRef.current) cancelAnimationFrame(progressRafRef.current);
      audioCtxRef.current?.close();
      releaseWakeLock();
    };
  }, [releaseWakeLock, crossfadeIfDue, nextIndex]);

  useEffect(() => {
    if (!isPlaying) {
      releaseWakeLock();
      return;
    }
    acquireWakeLock();
    // Hiding the page drops the lock
    const onVisible = () => { if (document.visibilityState === "visible") acquireWakeLock(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isPlaying, acquireWakeLock, releaseWakeLock]);

  const ensureAudioContext = useCallback(() => {
    if (audioCtxRef.current) return;
    // Android's level meters only see the output of this mode, not of the lower-latency ones. Its large
    // buffers make the visualiser coarse
    const ctx = new AudioContext({ latencyHint: "playback" });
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
    const paths = [[audioA, normGainA, gainA], [audioB, normGainB, gainB]] as const;
    setAnalyserNode(createTrackAnalyser(ctx, analyser, () => paths.flatMap(([el, norm, fade]) =>
      el.current ? [{ el: el.current, level: norm.gain.value * fade.gain.value }] : [])));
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

  const frameCount = useRef(0);

  const stopProgressTracking = useCallback(() => {
    if (progressRafRef.current) {
      cancelAnimationFrame(progressRafRef.current);
      progressRafRef.current = null;
    }
  }, []);

  /** Called by whichever notices first: the frame loop, or `ended` when the page is hidden. */
  const endClip = useCallback((el: HTMLAudioElement) => {
    el.onended = null;
    stopProgressTracking();
    setIsPlaying(false);
    cbRef.current.onClipEnd(false);
  }, [stopProgressTracking]);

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
          endClip(el);
          return;
        }

        crossfadeIfDue(el);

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
  }, [getActive, endClip, crossfadeIfDue]);

  /** Normalization gain known without downloading the track, or null. 1 when normalization is off. */
  const knownGain = useCallback(async (song: SongID3, normKey: string): Promise<number | null> => {
    if (!normalizationRef.current) return 1;
    return gainFromReplayGain(song.replayGain) ?? getStoredGain(normKey);
  }, []);

  /**
   * Measure a track that is already playing and ease into its gain, if it is still the current one.
   * Only for tracks with no ReplayGain and nothing stored: it takes the whole track, which outside
   * Chromium is a second download.
   */
  const measureInBackground = useCallback(
    (el: HTMLAudioElement, song: SongID3, streamUrl: string, gen: number) => {
      const outlined = song.duration <= maxWaveformSeconds();
      let peaks: Uint8Array | undefined;
      // Skipped before its turn to be decoded, it is left for the next play
      const check = () => { if (loadGenRef.current !== gen) throw new Error("track skipped"); };
      const measured = measureGain(normCacheKey(song.id, false), streamUrl, async (buffer) => {
        const reading = await readTrack(song, streamUrl, buffer, check);
        peaks = reading.peaks;
        return reading.rms;
      });
      // The one download and decode serves the waveform and the visualiser too
      if (outlined) providePeaks(song.id, () => measured.then(() => {
        if (!peaks) throw new Error("no audio decoded");
        return peaks;
      }));
      measured.then((gain) => {
        const ctx = audioCtxRef.current;
        const node = el === audioA.current ? normGainARef.current : normGainBRef.current;
        if (!ctx || !node || loadGenRef.current !== gen || !normalizationRef.current) return;
        node.gain.setTargetAtTime(gain, ctx.currentTime, LATE_GAIN_TC_S);
      }).catch(() => {
        // Plays at unity gain; the next play measures again
      });
    },
    [],
  );

  /**
   * Shared normalize → load pipeline.
   * Full tracks stream straight into the element. A clip whose gain is unknown is
   * downloaded and measured first, so it does not jump in level after it starts.
   * Returns "ok" if the element is ready to play, "stale" if superseded by
   * a newer load, or "error" if fetch/decode/load failed.
   */
  const loadTrack = useCallback(
    async (el: HTMLAudioElement, song: SongID3, streamUrl: string, isClip: boolean, gen: number): Promise<LoadResult> => {
      const normKey = normCacheKey(song.id, isClip);
      const normGainNode = getActiveNormGain();
      if (normGainNode) normGainNode.gain.value = 1;

      // From here these belong to this load; one it replaces leaves them alone
      setIsBuffering(true);
      setIsNormalizing(false);
      setBuffered(0);
      loadingRef.current = gen;

      const fail = (): LoadResult => {
        if (loadGenRef.current !== gen) return "stale";
        setIsBuffering(false);
        setIsNormalizing(false);
        loadingRef.current = -1;
        return "error";
      };

      let src = streamUrl;
      let measureLater = false;
      try {
        const gain = await knownGain(song, normKey);
        if (loadGenRef.current !== gen) return "stale";

        if (gain === null && isClip) {
          const { buffer, blobUrl } = await fetchAudioBuffer(streamUrl);
          src = blobUrl;
          if (loadGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return "stale"; }
          setIsBuffering(false);

          setIsNormalizing(true);
          const measured = await computeGainFromBuffer(normKey, buffer, (audio) => keepSamples(blobUrl, audio), () => {
            if (loadGenRef.current !== gen) throw new Error("clip skipped");
          });
          if (loadGenRef.current !== gen) { URL.revokeObjectURL(blobUrl); return "stale"; }
          setIsNormalizing(false);
          if (normGainNode && normalizationRef.current) normGainNode.gain.value = measured;
        } else {
          if (normGainNode) normGainNode.gain.value = gain ?? 1;
          measureLater = gain === null;
        }
      } catch {
        return fail();
      }

      try {
        await waitForLoad(el, src);
      } catch {
        releaseBlobSrc({ src });
        return fail();
      }
      if (loadGenRef.current !== gen) { releaseBlobSrc({ src }); return "stale"; }
      setIsBuffering(false);

      if (measureLater) measureInBackground(el, song, streamUrl, gen);
      loadingRef.current = -1;
      loadErrorsRef.current = 0;
      return "ok";
    },
    [getActiveNormGain, knownGain, measureInBackground],
  );

  const playClip = useCallback(
    /** `quick` trades the crossfade for a short taper, for a clip the listener asked for. */
    async (clip: Clip, quick = false) => {
      listensRef.current.stop();
      ensureAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        await audioCtxRef.current.resume();
      }

      const ctx = audioCtxRef.current!;
      const wasPlaying = modeRef.current === "clip";
      const useClipCrossfade = wasPlaying && !quick && clip.duration > CROSSFADE_S * 2;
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
      }
      // Silenced by the fade, but left playing until the new clip is on
      const oldEl = wasPlaying ? getActive() : null;
      if (taperTimerRef.current) clearTimeout(taperTimerRef.current);

      // Swap to the other element
      activeRef.current = activeRef.current === "a" ? "b" : "a";

      modeRef.current = "clip";
      prebufferRef.current = null;
      setNextReady(false);
      ++prebufferGenRef.current;
      clipRef.current = clip;
      crossfadeFiredRef.current = false;
      setNowPlaying({ kind: "clip" });
      requestPause(false);
      clearPositionState();

      const gen = ++loadGenRef.current;
      const streamUrl = reverbApi.streamUrl(clip.song.id, clip.seekOffset, clip.duration);
      const el = getActive()!;
      const inGain = getActiveGain();

      const isClip = streamUrl.includes("startTime");
      const result = await loadTrack(el, clip.song, streamUrl, isClip, gen);
      if (result === "stale") return;
      if (result === "error") {
        if (++loadErrorsRef.current < MAX_LOAD_ERRORS) cbRef.current.onClipEnd(false);
        else {
          getInactive()?.pause();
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

      // Unlike a timer, this holds off while paused. The old clip's element is no longer active.
      el.onended = () => { if (modeRef.current === "clip" && getActive() === el) endClip(el); };

      setProgress(0);
      if (pauseRequestedRef.current) {
        oldEl?.pause();
        return setIsPlaying(false);
      }
      const started = await startPlaying(el);
      if (oldEl && oldEl !== el) taperTimerRef.current = setTimeout(() => oldEl.pause(), taperMs);
      if (!started) return;
      setIsPlaying(true);
      startProgressTracking();

    },
    [ensureAudioContext, getActive, getInactive, getActiveGain, loadTrack, startProgressTracking, endClip, requestPause],
  );

  /** Prebuffer the next album track on the inactive audio element. */
  const prebufferNext = useCallback(async () => {
    const nextIdx = nextIndex();
    if (nextIdx >= albumSongsRef.current.length) return;

    const gen = ++prebufferGenRef.current;
    const song = albumSongsRef.current[nextIdx];
    const el = getInactive()!;

    try {
      const gainValue = await knownGain(song, normCacheKey(song.id, false));
      // The track before may still be playing out its last moment on this element
      await whenSilent(el);
      if (prebufferGenRef.current !== gen) return;

      await waitForLoad(el, reverbApi.streamUrl(song.id));
      if (prebufferGenRef.current !== gen) return;

      prebufferRef.current = { index: nextIdx, gainValue };
      setNextReady(true);
    } catch {
      // Prebuffer failed — will load on demand when track is requested
    }
  }, [getInactive, knownGain, nextIndex]);

  const playAlbumTrack = useCallback(
    async (index: number, paused = false) => {
      if (modeRef.current !== "album") return;
      if (index >= albumSongsRef.current.length) {
        // "Next" on the last track gets here with it still playing
        getActive()?.pause();
        setIsPlaying(false);
        stopProgressTracking();
        cbRef.current.onAlbumEnd();
        return;
      }

      const gen = ++loadGenRef.current;
      ++prebufferGenRef.current; // cancel in-flight prebuffer

      // The old track's position must not be read as the new one's while it loads
      listensRef.current.stop();
      stopProgressTracking();
      setProgress(0);
      setPosition(0);

      albumIndexRef.current = index;
      setAlbumTrackIndex(index);
      cbRef.current.onAlbumTrackChange(index);

      const song = albumSongsRef.current[index];
      setNowPlaying({ kind: "track", song });
      requestPause(paused);
      clearPositionState();
      const prebuffered = prebufferRef.current;
      prebufferRef.current = null;
      setNextReady(false);
      setBuffered(0);

      const setOnEnded = (el: HTMLAudioElement) => {
        el.onended = () => playTrackRef.current(nextIndex());
      };

      if (prebuffered && prebuffered.index === index) {
        // Track is prebuffered on the inactive element — swap and play instantly
        const oldEl = getActive()!;
        const oldGain = getActiveGain();
        // Handing over at the end of a track: let it finish. Otherwise it goes once the new one is on
        const tail = isSounding(oldEl) && oldEl.duration - oldEl.currentTime <= HANDOVER_S;
        oldEl.onended = null;
        activeRef.current = activeRef.current === "a" ? "b" : "a";
        resetGains();
        if (tail && oldGain) oldGain.gain.value = 1;

        const el = getActive()!;
        const normGain = getActiveNormGain();
        if (normGain) normGain.gain.value = normalizationRef.current ? prebuffered.gainValue ?? 1 : 1;
        if (normalizationRef.current && prebuffered.gainValue === null) {
          measureInBackground(el, song, reverbApi.streamUrl(song.id), gen);
        }

        setOnEnded(el);
        const started = await startPlaying(el);
        if (!tail) oldEl.pause();
        if (!started) return;
        setIsPlaying(true);
        listensRef.current.start(song.id, song.duration, Date.now());
        startProgressTracking();
      } else {
        // Not prebuffered: whatever is sounding plays on while this loads on the other element
        let el = getActive()!;
        if (isSounding(el)) {
          el.onended = null;
          activeRef.current = activeRef.current === "a" ? "b" : "a";
          el = getActive()!;
        }
        setIsPlaying(false);

        setOnEnded(el);

        const result = await loadTrack(el, song, reverbApi.streamUrl(song.id), false, gen);
        if (result === "stale") return;
        if (result === "error") {
          if (++loadErrorsRef.current < MAX_LOAD_ERRORS) playTrackRef.current(nextIndex(true));
          else {
            getInactive()?.pause();
            toast.error(LOAD_ERRORS_MESSAGE);
          }
          return;
        }

        resetGains();
        if (pauseRequestedRef.current) {
          getInactive()?.pause();
          setIsPlaying(false);
        } else {
          const started = await startPlaying(el);
          getInactive()?.pause();
          if (!started) return;
          setIsPlaying(true);
          startProgressTracking();
        }
        listensRef.current.start(song.id, song.duration, Date.now());
      }

      prebufferNext();
    },
    [getActive, getInactive, getActiveGain, getActiveNormGain, resetGains, loadTrack, measureInBackground, startProgressTracking, stopProgressTracking, prebufferNext, requestPause, nextIndex],
  );

  useEffect(() => { playTrackRef.current = playAlbumTrack; }, [playAlbumTrack]);

  const playAlbum = useCallback(
    async (songs: SongID3[], startIndex: number, paused = false, repeat: Repeat = "off") => {
      // Before anything is waited for, so that an edit meanwhile is not undone
      albumSongsRef.current = songs;
      albumIndexRef.current = startIndex;
      repeatRef.current = repeat;
      ensureAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        await audioCtxRef.current.resume();
      }

      if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
      getInactive()?.pause();
      // A track prebuffered for the previous album must not stand in for one of this album's
      prebufferRef.current = null;
      setNextReady(false);
      ++prebufferGenRef.current;

      modeRef.current = "album";
      resetGains();

      await playAlbumTrack(albumIndexRef.current, paused);
    },
    [ensureAudioContext, getInactive, resetGains, playAlbumTrack],
  );

  /** Change what comes after the track that is on, without disturbing it. `index` is where that track is now. */
  const setQueue = useCallback((songs: SongID3[], index: number, repeat: Repeat) => {
    const before = albumSongsRef.current[nextIndex()]?.id;
    albumSongsRef.current = songs;
    albumIndexRef.current = index;
    repeatRef.current = repeat;
    setAlbumTrackIndex(index);
    if (modeRef.current !== "album") return;
    const next = nextIndex();
    if (prebufferRef.current && songs[next]?.id === before) {
      prebufferRef.current.index = next;
      return;
    }
    prebufferRef.current = null;
    setNextReady(false);
    ++prebufferGenRef.current;
    // While the track itself still loads, what follows is fetched once it is in
    if (loadingRef.current !== loadGenRef.current) prebufferNext();
  }, [nextIndex, prebufferNext]);

  const pause = useCallback(() => {
    requestPause(true);
    getActive()?.pause();
    getInactive()?.pause(); // the outgoing half of a crossfade
    setIsPlaying(false);
    stopProgressTracking();
  }, [getActive, getInactive, stopProgressTracking, requestPause]);

  const resume = useCallback(async () => {
    requestPause(false);
    const el = getActive();
    // While loading, the element still holds the previous track
    if (!el || loadingRef.current === loadGenRef.current) return;
    if (audioCtxRef.current?.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    // A failed element stays dead until reloaded
    if (el.error) {
      const at = el.currentTime;
      el.load();
      el.currentTime = at;
    }
    if (!(await startPlaying(el))) return;
    setIsPlaying(true);
    startProgressTracking();
  }, [getActive, startProgressTracking, requestPause]);

  const stop = useCallback(() => {
    listensRef.current.stop();
    loadErrorsRef.current = 0;
    ++loadGenRef.current; // a load still in flight must not start playing
    setIsBuffering(false);
    setIsNormalizing(false);
    const a = audioA.current;
    const b = audioB.current;
    a?.pause();
    b?.pause();
    setNowPlaying(null);
    if (taperTimerRef.current) clearTimeout(taperTimerRef.current);
    stopProgressTracking();
    resetGains();
    prebufferRef.current = null;
    setNextReady(false);
    setIsStalled(false);
    setBuffered(0);
    ++prebufferGenRef.current;
    modeRef.current = "idle";
    setIsPlaying(false);
    setProgress(0);
    setPosition(0);
  }, [stopProgressTracking, resetGains]);

  const seek = useCallback((time: number) => {
    const el = getActive();
    // While loading, the element still holds the previous track
    if (!el || loadingRef.current === loadGenRef.current || !isFinite(el.duration)) return;
    el.currentTime = Math.min(Math.max(0, time), el.duration);
    // The frame loop isn't running while paused
    setPosition(el.currentTime);
    setProgress(el.currentTime / el.duration);
  }, [getActive]);

  const nextTrack = useCallback(() => playAlbumTrack(nextIndex(true)), [playAlbumTrack, nextIndex]);

  const previousTrack = useCallback(async () => {
    // While loading, the element's position is still the old track's
    const loading = loadingRef.current === loadGenRef.current;
    if (!loading && (getActive()?.currentTime ?? 0) > RESTART_AFTER_S) seek(0);
    else await playAlbumTrack(Math.max(0, albumIndexRef.current - 1));
  }, [getActive, playAlbumTrack, seek]);

  /** Sounding, or about to: what a play button should answer to. */
  const wantsPlay = isPlaying || ((isBuffering || isNormalizing) && !pauseRequested);

  useMediaSession(nowPlaying, wantsPlay, {
    play: resume,
    pause,
    next: () => {
      if (modeRef.current === "clip") cbRef.current.onClipEnd(true);
      else nextTrack();
    },
    previous: previousTrack,
    currentTime: () => getActive()?.currentTime ?? 0,
    seek,
  });

  return {
    nowPlaying,
    playClip,
    playAlbum,
    playAlbumTrack,
    setQueue,
    nextTrack,
    previousTrack,
    seek,
    pause,
    resume,
    stop,
    isPlaying,
    wantsPlay,
    pauseRequested,
    isBuffering,
    isNormalizing,
    isStalled,
    buffered,
    nextReady,
    progress,
    position,
    albumTrackIndex,
    analyserNode,
    normalizationEnabled,
    setNormalizationEnabled,
  };
}
