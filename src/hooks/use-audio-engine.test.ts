// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useAudioEngine } from "./use-audio-engine";
import { fetchAudioBuffer } from "@/lib/normalize";
import type { SongID3 } from "@/types/api";

// Network and decoding are boundaries; jsdom also has no media playback or Web Audio
vi.mock("@/lib/normalize", () => ({
  fetchAudioBuffer: vi.fn(),
  computeGainFromBuffer: vi.fn(async () => 1),
  normCacheKey: (id: string) => id,
}));

const node = () => ({
  connect: vi.fn(),
  gain: {
    value: 1,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  },
});

const songs = [{ id: "1", title: "One" }] as SongID3[];
const play = vi.fn(async () => {});
let root: Root;
let engine: ReturnType<typeof useAudioEngine>;
let finishFetch: () => void;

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
  vi.stubGlobal("AudioContext", class {
    state = "running";
    currentTime = 0;
    createAnalyser = node;
    createGain = node;
    createMediaElementSource = node;
    close = vi.fn();
  });
  window.HTMLMediaElement.prototype.play = play;
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = function () {
    if (this.getAttribute("src")) this.dispatchEvent(new Event("canplay"));
  };
  URL.revokeObjectURL = vi.fn();
  vi.mocked(fetchAudioBuffer).mockImplementation(
    () => new Promise((resolve) => {
      finishFetch = () => resolve({ buffer: new ArrayBuffer(0), blobUrl: "blob:track" });
    }),
  );
  play.mockClear();
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Harness)));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

/** Let the pending fetch and the load that follows it run to the end. */
const finishLoading = () => act(async () => {
  finishFetch();
  await new Promise((r) => setTimeout(r, 10));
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
