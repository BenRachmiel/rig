// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useAudioEngine } from "./use-audio-engine";
import { fetchAudioBuffer, getStoredGain, measureGain } from "@/lib/normalize";
import { useSettingsStore } from "@/stores/settings-store";
import type { Clip } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";

// Network, IndexedDB and decoding are boundaries; jsdom also has no media playback or Web Audio
vi.mock("@/lib/normalize", async (importOriginal) => ({
  gainFromReplayGain: (await importOriginal<typeof import("@/lib/normalize")>()).gainFromReplayGain,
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

function Harness() {
  engine = useAudioEngine({
    onClipEnd: vi.fn(),
    onCrossfadeStart: vi.fn(),
    onAlbumTrackChange: vi.fn(),
    onAlbumEnd: vi.fn(),
  });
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
    expect(measureGain).toHaveBeenCalledWith("1", "/api/reverb/stream?id=1");
    expect(normGainA().setTargetAtTime).toHaveBeenCalledWith(2, 0, expect.any(Number));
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
