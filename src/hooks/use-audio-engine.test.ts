// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useAudioEngine } from "./use-audio-engine";
import { computeGainFromBuffer, fetchAudioBuffer, getStoredGain, measureGain } from "@/lib/normalize";
import { useSettingsStore } from "@/stores/settings-store";
import { useWaveforms } from "@/lib/waveform";
import type { Clip } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";

// Network, IndexedDB and decoding are boundaries; jsdom also has no media playback or Web Audio
vi.mock("@/lib/normalize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/normalize")>()),
  fetchAudioBuffer: vi.fn(),
  computeGainFromBuffer: vi.fn(async () => 0.5),
  getStoredGain: vi.fn(),
  measureGain: vi.fn(),
  normCacheKey: (id: string, isClip: boolean) => (isClip ? `${id}:clip` : id),
}));

// Same store without persistence: Node's own localStorage global hides jsdom's
vi.mock("@/stores/settings-store", async () => {
  const { create } = await import("zustand");
  return {
    useSettingsStore: create<{ normalizationEnabled: boolean }>(() => ({ normalizationEnabled: true })),
  };
});

type FakeNode = ReturnType<typeof node>;
const node = () => ({
  connect: vi.fn(),
  gain: {
    value: 1,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  },
});

const songs = [{ id: "1", title: "One" }, { id: "2", title: "Two" }] as SongID3[];
const play = vi.fn(async () => {});
let root: Root;
let engine: ReturnType<typeof useAudioEngine>;
let gains: FakeNode[];
/** Elements waiting for the browser to report they can play. */
let loading: HTMLMediaElement[];

const callbacks = {
  onClipEnd: vi.fn(),
  onCrossfadeStart: vi.fn(),
  onAlbumTrackChange: vi.fn(),
  onAlbumEnd: vi.fn(),
};

function Harness() {
  engine = useAudioEngine(callbacks);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  gains = [];
  loading = [];
  vi.stubGlobal("AudioContext", class {
    state = "running";
    currentTime = 0;
    createAnalyser = node;
    createGain = () => { const n = node(); gains.push(n); return n; };
    createMediaElementSource = node;
    close = vi.fn();
  });
  window.HTMLMediaElement.prototype.play = play;
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = function () {
    if (this.getAttribute("src")) loading.push(this);
  };
  URL.revokeObjectURL = vi.fn();
  vi.mocked(getStoredGain).mockResolvedValue(null);
  vi.mocked(measureGain).mockResolvedValue(2);
  vi.mocked(fetchAudioBuffer).mockResolvedValue({ buffer: new ArrayBuffer(0), blobUrl: "blob:clip" });
  vi.mocked(computeGainFromBuffer).mockImplementation(async () => 0.5);
  vi.mocked(fetchAudioBuffer).mockClear();
  vi.mocked(measureGain).mockClear();
  play.mockClear();
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Harness)));
});

afterEach(() => {
  // A load left pending must not resolve into the next test
  act(() => engine.stop());
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((r) => setTimeout(r, 10)));

/** Report every pending element as playable, then let what follows run. */
const finishLoading = async () => {
  await settle();
  for (const el of loading.splice(0)) el.dispatchEvent(new Event("canplay"));
  await settle();
};

// createGain order in ensureAudioContext: crossfade A, crossfade B, normalization A, normalization B
const normGainA = () => gains[2].gain;

describe("useAudioEngine with a changing queue", () => {
  const extra = { id: "3", title: "Three" } as SongID3;

  it("plays what was put after the current track, not what was fetched ahead", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    await finishLoading();
    expect(engine.nextReady).toBe(true);
    act(() => engine.setQueue([songs[0], extra, songs[1]], 0, "off"));
    expect(engine.nextReady).toBe(false);
    expect(engine.isPlaying).toBe(true);
    await act(async () => { engine.nextTrack(); });
    expect(engine.nowPlaying).toMatchObject({ song: extra });
  });

  it("keeps what was fetched ahead when it still comes next", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    await finishLoading();
    act(() => engine.setQueue([extra, ...songs], 1, "off"));
    expect(engine.nextReady).toBe(true);
    await act(async () => { engine.nextTrack(); });
    expect(engine.albumTrackIndex).toBe(2);
    expect(engine.nowPlaying).toMatchObject({ song: songs[1] });
  });

  it("goes round when repeating, and past a repeated track when asked", async () => {
    await act(async () => { engine.playAlbum(songs, 1, false, "all"); });
    await finishLoading();
    await act(async () => { engine.nextTrack(); });
    expect(engine.albumTrackIndex).toBe(0);
    expect(callbacks.onAlbumEnd).not.toHaveBeenCalled();
    act(() => engine.setQueue(songs, 0, "one"));
    await finishLoading();
    await act(async () => { engine.nextTrack(); });
    expect(engine.albumTrackIndex).toBe(1);
  });

  it("starts a repeated track again when it ends", async () => {
    await act(async () => { engine.playAlbum(songs, 0, false, "one"); });
    await settle();
    const [el] = loading;
    await finishLoading();
    await act(async () => { el.onended?.(new Event("ended")); });
    expect(engine.albumTrackIndex).toBe(0);
    expect(callbacks.onAlbumEnd).not.toHaveBeenCalled();
  });
});

describe("useAudioEngine while a track loads", () => {
  it("plays once loaded", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(play).toHaveBeenCalledTimes(1);
    expect(engine.isPlaying).toBe(true);
  });

  it("ignores resume, which would play the previous track", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await act(() => engine.resume());
    expect(play).not.toHaveBeenCalled();
  });

  it("stays stopped when stopped mid-load", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    act(() => engine.stop());
    expect(engine.isBuffering).toBe(false);
    await finishLoading();
    expect(play).not.toHaveBeenCalled();
    expect(engine.isPlaying).toBe(false);
    expect(engine.isBuffering).toBe(false);
  });
});

describe("useAudioEngine streaming", () => {
  it("points the element at the stream URL instead of downloading the track first", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await settle();
    expect(loading[0].getAttribute("src")).toBe("/api/reverb/stream?id=1");
    expect(fetchAudioBuffer).not.toHaveBeenCalled();
  });

  it("uses the track's ReplayGain without measuring", async () => {
    const rg = [{ ...songs[0], replayGain: { trackGain: -6.0206 } }] as SongID3[];
    await act(async () => { engine.playAlbum(rg, 0); });
    await finishLoading();
    expect(normGainA().value).toBeCloseTo(0.5);
    expect(measureGain).not.toHaveBeenCalled();
  });

  it("uses a stored gain without measuring", async () => {
    vi.mocked(getStoredGain).mockResolvedValue(1.5);
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(normGainA().value).toBe(1.5);
    expect(measureGain).not.toHaveBeenCalled();
  });

  it("starts an unknown track at unity gain and eases into the measured gain", async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(play).toHaveBeenCalled();
    expect(normGainA().value).toBe(1);
    expect(measureGain).toHaveBeenCalledWith("1", "/api/reverb/stream?id=1", expect.any(Function));
    expect(normGainA().setTargetAtTime).toHaveBeenCalledWith(2, 0, expect.any(Number));
  });

  it("shows no placeholder for a track too long to outline", async () => {
    const shown: unknown[] = [];
    const stop = useWaveforms.subscribe((s) => shown.push(s["1"]));
    await act(async () => { engine.playAlbum([{ ...songs[0], duration: 3600 }], 0); });
    await finishLoading();
    stop();
    expect(measureGain).toHaveBeenCalled();
    expect(shown).not.toContain("pending");
  });

  it("does not decode a track skipped before its measurement got to it", async () => {
    const decode = vi.fn();
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = decode; });
    await act(async () => { engine.playAlbum([{ ...songs[0], duration: 200 }], 0); });
    await finishLoading();
    const measure = vi.mocked(measureGain).mock.calls[0][2];
    act(() => engine.stop());
    await expect(measure(() => new ArrayBuffer(1))).rejects.toThrow("track skipped");
    expect(decode).not.toHaveBeenCalled();
  });

  it("drops a measurement that lands after the track changed", async () => {
    let finishMeasure!: (g: number) => void;
    vi.mocked(measureGain).mockImplementationOnce(() => new Promise((r) => { finishMeasure = r; }));
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    act(() => engine.stop());
    finishMeasure(2);
    await settle();
    expect(normGainA().setTargetAtTime).not.toHaveBeenCalled();
  });

  it("does not measure with normalization off", async () => {
    act(() => useSettingsStore.setState({ normalizationEnabled: false }));
    vi.mocked(getStoredGain).mockClear();
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(measureGain).not.toHaveBeenCalled();
    expect(getStoredGain).not.toHaveBeenCalled();
    act(() => useSettingsStore.setState({ normalizationEnabled: true }));
  });

  it("still measures a clip with unknown gain before playing it", async () => {
    const clip = { song: songs[0], seekOffset: 30, duration: 20 } as Clip;
    await act(async () => { engine.playClip(clip); });
    await finishLoading();
    expect(fetchAudioBuffer).toHaveBeenCalledWith("/api/reverb/stream?id=1&startTime=30&duration=20");
    // playClip swaps elements before loading, so the clip is on B
    expect(gains[3].gain.value).toBe(0.5);
    expect(play).toHaveBeenCalled();
  });

  it("does not give a clip the gain, or the end of loading, of the one it replaced", async () => {
    const clip = (i: number) => ({ song: songs[i], seekOffset: 30, duration: 20 }) as Clip;
    const measured: ((gain: number) => void)[] = [];
    vi.mocked(computeGainFromBuffer).mockImplementation(() => new Promise((r) => { measured.push(r); }));
    await act(async () => { engine.playClip(clip(0)); });
    await settle();
    await act(async () => { engine.playClip(clip(1)); });
    await settle();
    // The second clip is on A
    await act(async () => measured[0](0.1));
    expect(normGainA().value).toBe(1);
    expect(engine.isNormalizing).toBe(true);
    await act(async () => measured[1](0.8));
    expect(normGainA().value).toBe(0.8);
    expect(engine.isNormalizing).toBe(false);
  });
});

describe("useAudioEngine when play() is rejected", () => {
  it("treats an AbortError (a newer load replaced the source) as superseded", async () => {
    play.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(engine.isPlaying).toBe(false);
  });

  it("still surfaces any other rejection", async () => {
    play.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    // Caught as soon as it is created, so the rejection is never unhandled
    let error: unknown;
    await act(async () => { engine.playAlbum(songs, 0).catch((e) => { error = e; }); });
    await finishLoading();
    expect(error).toMatchObject({ name: "NotAllowedError" });
  });
});

describe("useAudioEngine network state", () => {
  const startPlaying = async () => {
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    const el = play.mock.contexts[0] as unknown as HTMLAudioElement;
    Object.defineProperty(el, "paused", { value: false, configurable: true });
    return el;
  };

  it("flags a stall when playback runs dry, and clears it on resume", async () => {
    const el = await startPlaying();
    act(() => { el.dispatchEvent(new Event("waiting")); });
    expect(engine.isStalled).toBe(true);
    act(() => { el.dispatchEvent(new Event("playing")); });
    expect(engine.isStalled).toBe(false);
  });

  it("reports how much of the track is buffered", async () => {
    const el = await startPlaying();
    Object.defineProperty(el, "duration", { value: 100, configurable: true });
    Object.defineProperty(el, "buffered", {
      value: { length: 1, start: () => 0, end: () => 40 },
      configurable: true,
    });
    act(() => { el.dispatchEvent(new Event("progress")); });
    expect(engine.buffered).toBeCloseTo(0.4);
  });

  it("clears the network state on stop", async () => {
    const el = await startPlaying();
    act(() => { el.dispatchEvent(new Event("waiting")); });
    act(() => engine.stop());
    expect(engine.isStalled).toBe(false);
    expect(engine.buffered).toBe(0);
  });
});

describe("useAudioEngine wake lock", () => {
  it("asks again when the page comes back, since hiding it drops the lock", async () => {
    const locks: EventTarget[] = [];
    const request = vi.fn(async () => {
      const lock = Object.assign(new EventTarget(), { release: vi.fn() });
      locks.push(lock);
      return lock;
    });
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    await act(async () => { engine.playAlbum(songs, 0); });
    await finishLoading();
    expect(request).toHaveBeenCalledTimes(1);
    locks[0].dispatchEvent(new Event("release"));
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(request).toHaveBeenCalledTimes(2);
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  });
});

describe("useAudioEngine media controls", () => {
  const tracks = [
    { id: "1", title: "One", artist: "A", album: "X", coverArt: "al-1" },
    { id: "2", title: "Two", artist: "A", album: "X", coverArt: "al-1" },
  ] as SongID3[];
  const clip = { song: tracks[0], seekOffset: 30, duration: 20 } as Clip;

  // jsdom has no Media Session API
  let session: {
    metadata: MediaMetadataInit | null;
    playbackState: MediaSessionPlaybackState;
    setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => void;
    setPositionState: ReturnType<typeof vi.fn>;
  };
  let handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler | null>>;

  beforeEach(() => {
    handlers = {};
    session = {
      metadata: null,
      playbackState: "none",
      setActionHandler: (action, handler) => { handlers[action] = handler; },
      setPositionState: vi.fn(),
    };
    Object.defineProperty(navigator, "mediaSession", { value: session, configurable: true });
    vi.stubGlobal("MediaMetadata", class {
      constructor(init: MediaMetadataInit) { Object.assign(this, init); }
    });
    callbacks.onClipEnd.mockClear();
  });

  afterEach(() => {
    act(() => engine.stop());
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });

  const run = (action: MediaSessionAction, details: Partial<MediaSessionActionDetails> = {}) =>
    act(async () => { handlers[action]!({ action, ...details }); });

  const start = async (load: () => Promise<void>) => {
    await act(async () => { load(); });
    await finishLoading();
    const el = play.mock.contexts.at(-1) as unknown as HTMLAudioElement;
    Object.defineProperty(el, "duration", { value: 100, configurable: true });
    return el;
  };

  it("publishes the track with artwork and album controls", async () => {
    await start(() => engine.playAlbum(tracks, 0));
    expect(session.metadata).toMatchObject({ title: "One", artist: "A", album: "X" });
    expect(session.metadata!.artwork).toContainEqual({ src: "/api/reverb/getCoverArt?id=al-1&size=512", sizes: "512x512" });
    expect(session.playbackState).toBe("playing");
    for (const action of ["play", "pause", "nexttrack", "previoustrack", "seekto"] as const) {
      expect(handlers[action]).toBeTypeOf("function");
    }
  });

  it("keeps clips anonymous and offers no seeking", async () => {
    await start(() => engine.playClip(clip));
    expect(session.metadata).toMatchObject({ title: "Discovering...", artist: "Reverb" });
    expect(JSON.stringify(session.metadata)).not.toContain("al-1");
    expect(handlers.seekto).toBeNull();
    expect(handlers.previoustrack).toBeNull();
    await run("nexttrack");
    expect(callbacks.onClipEnd).toHaveBeenCalledExactlyOnceWith(true);
  });

  it.each([[false, 2], [true, 0.4]])("fades between clips, quick: %s", async (quick, seconds) => {
    await start(() => engine.playClip(clip));
    const incoming = gains[0].gain; // clips alternate: B, then A
    await start(() => engine.playClip({ ...clip, song: tracks[1] }, quick));
    expect(incoming.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(1, seconds);
  });

  it("advances to the next track when one ends, with no frame loop to help", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const el = await start(() => engine.playAlbum(tracks, 0));
    await finishLoading(); // the prebuffered next track
    await act(async () => { el.onended!(new Event("ended")); });
    await settle();
    expect(session.metadata).toMatchObject({ title: "Two" });
    expect(engine.isPlaying).toBe(true);
  });

  it("ends a clip once when the frame loop and then the element both notice", async () => {
    let frame: FrameRequestCallback = () => {};
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { frame = f; return 1; });
    const el = await start(() => engine.playClip(clip));
    el.currentTime = clip.duration;
    act(() => frame(0));
    act(() => { el.onended?.(new Event("ended")); });
    expect(callbacks.onClipEnd).toHaveBeenCalledTimes(1);
  });

  it("starts the crossfade from timeupdate when there are no frames", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    callbacks.onCrossfadeStart.mockClear();
    const el = await start(() => engine.playClip(clip));
    Object.defineProperty(el, "paused", { value: false, configurable: true });
    el.currentTime = clip.duration - 1;
    act(() => { el.dispatchEvent(new Event("timeupdate")); });
    act(() => { el.dispatchEvent(new Event("timeupdate")); });
    expect(callbacks.onCrossfadeStart).toHaveBeenCalledTimes(1);
  });

  it("does not skip a paused clip", async () => {
    // Installed before the clip starts, so a wall-clock timer set then would be caught
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await start(() => engine.playClip(clip));
    await run("pause");
    act(() => { vi.advanceTimersByTime(clip.duration * 2000); });
    vi.useRealTimers();
    expect(callbacks.onClipEnd).not.toHaveBeenCalled();
    expect(session.playbackState).toBe("paused");
  });

  it.each([
    ["clip", () => engine.playClip(clip)],
    ["album track", () => engine.playAlbum(tracks, 0)],
  ])("stays paused when paused while the %s loads, until resumed", async (_, load) => {
    await act(async () => { load(); });
    await run("pause");
    expect(session.playbackState).toBe("paused");
    await finishLoading();
    expect(play).not.toHaveBeenCalled();
    await act(() => engine.resume());
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("follows a pause and resume the system made on its own", async () => {
    const el = await start(() => engine.playAlbum(tracks, 0));
    // A stale pause event from an element that is already playing again is ignored
    Object.defineProperty(el, "paused", { value: false, configurable: true });
    act(() => { el.dispatchEvent(new Event("pause")); });
    expect(engine.isPlaying).toBe(true);
    Object.defineProperty(el, "paused", { value: true, configurable: true });
    act(() => { el.dispatchEvent(new Event("pause")); });
    expect(session.playbackState).toBe("paused");
    act(() => { el.dispatchEvent(new Event("playing")); });
    expect(session.playbackState).toBe("playing");
  });

  it("reports a stream that dies part way, and reloads it on play", async () => {
    const el = await start(() => engine.playAlbum(tracks, 0));
    el.currentTime = 40;
    Object.defineProperty(el, "error", { value: { code: 2 }, configurable: true });
    act(() => { el.dispatchEvent(new Event("error")); });
    expect(session.playbackState).toBe("paused");
    loading.length = 0;
    await act(() => engine.resume());
    expect(loading).toContain(el);
    expect(el.currentTime).toBe(40);
  });

  it("stops the audio on next from the last track", async () => {
    await start(() => engine.playAlbum(tracks, 1));
    const pause = vi.mocked(window.HTMLMediaElement.prototype.pause);
    pause.mockClear();
    await run("nexttrack");
    expect(pause).toHaveBeenCalled();
    expect(callbacks.onAlbumEnd).toHaveBeenCalled();
  });

  it("does not play a track prebuffered for another album", async () => {
    await start(() => engine.playAlbum(tracks, 0));
    await finishLoading(); // prebuffers "Two"
    const other = [tracks[0], { ...tracks[1], id: "9", title: "Other two" }];
    await act(async () => { engine.playAlbum(other, 1); });
    await settle();
    expect(loading.at(-1)!.getAttribute("src")).toBe("/api/reverb/stream?id=9");
  });

  it("seeks within the track, clamped to its length, and reports the position", async () => {
    const el = await start(() => engine.playAlbum(tracks, 0));
    await run("seekto", { seekTime: 40 });
    expect(el.currentTime).toBe(40);
    expect(engine.progress).toBeCloseTo(0.4);
    await run("seekbackward");
    expect(el.currentTime).toBe(30);
    await run("seekforward", { seekOffset: 500 });
    expect(el.currentTime).toBe(100);
    act(() => { el.dispatchEvent(new Event("seeked")); });
    expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 100, position: 100, playbackRate: 1 });
  });

  it("steps back a track", async () => {
    await start(() => engine.playAlbum(tracks, 1));
    await run("previoustrack");
    await finishLoading();
    expect(session.metadata).toMatchObject({ title: "One" });
  });

  it("restarts the track instead, once a few seconds in", async () => {
    const el = await start(() => engine.playAlbum(tracks, 1));
    el.currentTime = 10;
    await act(() => engine.previousTrack());
    expect(el.currentTime).toBe(0);
    expect(session.metadata).toMatchObject({ title: "Two" });
    await act(async () => { engine.previousTrack(); });
    await finishLoading();
    expect(session.metadata).toMatchObject({ title: "One" });
  });

  it("clears the session on stop", async () => {
    await start(() => engine.playAlbum(tracks, 0));
    act(() => engine.stop());
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe("none");
    expect(handlers.play).toBeNull();
  });
});

describe("useAudioEngine never falls silent between tracks", () => {
  // A browser that stops and restarts in the background is muted by Android
  const tracks = [{ id: "1", title: "One" }, { id: "2", title: "Two" }] as SongID3[];
  let pause: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    pause = vi.fn();
    window.HTMLMediaElement.prototype.pause = pause as () => void;
  });

  const lastPlayed = () => play.mock.contexts.at(-1) as unknown as HTMLAudioElement;
  const sounding = (el: HTMLAudioElement, currentTime: number) => {
    Object.defineProperty(el, "paused", { value: false, configurable: true });
    Object.defineProperty(el, "duration", { value: 100, configurable: true });
    el.currentTime = currentTime;
  };
  const start = async (load: () => Promise<void>) => {
    await act(async () => { load(); });
    await finishLoading();
    await finishLoading(); // the next track, prebuffered
    return lastPlayed();
  };

  it("starts the next track just before the end, and lets the last moment play out", async () => {
    const first = await start(() => engine.playAlbum(tracks.concat({ id: "3" } as SongID3), 0));
    sounding(first, 99);
    await act(async () => { first.dispatchEvent(new Event("timeupdate")); });
    expect(play).toHaveBeenCalledTimes(1);

    pause.mockClear();
    first.currentTime = 99.8;
    await act(async () => { first.dispatchEvent(new Event("timeupdate")); });
    await settle();
    expect(play).toHaveBeenCalledTimes(2);
    expect(lastPlayed()).not.toBe(first);
    expect(pause.mock.contexts).not.toContain(first);
    expect(first.onended).toBeNull();
    // Its element is reused for the track after only once it has finished
    expect(first.getAttribute("src")).toBe("/api/reverb/stream?id=1");
    await act(async () => { first.dispatchEvent(new Event("ended")); });
    await settle();
    expect(first.getAttribute("src")).toBe("/api/reverb/stream?id=3");
  });

  it("stops a skipped track only after the next one is on", async () => {
    const first = await start(() => engine.playAlbum(tracks, 0));
    sounding(first, 10);
    pause.mockClear();
    await act(async () => { engine.nextTrack(); });
    await settle();
    const stopped = pause.mock.contexts.indexOf(first);
    expect(stopped).toBeGreaterThanOrEqual(0);
    expect(pause.mock.invocationCallOrder[stopped]).toBeGreaterThan(play.mock.invocationCallOrder.at(-1)!);
  });

  it("keeps the current track on while one that was not prebuffered loads", async () => {
    const second = await start(() => engine.playAlbum(tracks, 1));
    sounding(second, 1);
    pause.mockClear();
    await act(async () => { engine.previousTrack(); });
    await settle();
    expect(pause.mock.contexts).not.toContain(second);
    await finishLoading();
    expect(lastPlayed()).not.toBe(second);
    expect(pause.mock.contexts).toContain(second);
  });

  it("keeps a skipped clip on until the next one has started", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const clip = (i: number) => ({ song: tracks[i], seekOffset: 30, duration: 20 }) as Clip;
    await act(async () => { engine.playClip(clip(0)); });
    await finishLoading();
    const first = lastPlayed();
    pause.mockClear();
    await act(async () => { engine.playClip(clip(1), true); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(pause.mock.contexts).not.toContain(first);
    await finishLoading();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(pause.mock.contexts).toContain(first);
    vi.useRealTimers();
  });
});
