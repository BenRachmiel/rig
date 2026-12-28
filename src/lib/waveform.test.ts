import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bufferTrack, computePeaks, maxWaveformSeconds, providePeaks, useDownload, useWaveforms } from "./waveform";
import { decodeAudio } from "./normalize";
import { promiseSamples } from "./track-analyser";
import type { SongID3 } from "@/types/api";

const audio = (...channels: number[][]) => ({
  numberOfChannels: channels.length,
  length: channels[0].length,
  getChannelData: (i: number) => Float32Array.from(channels[i]),
});

describe("computePeaks", () => {
  /** A track whose slices are each ten samples at one level. */
  const levels = (of: (bar: number) => number) => Array.from({ length: 960 }, (_, i) => of(Math.floor(i / 10)));

  it("stretches the average loudness of the slices over the track's own range", () => {
    // Loud material throughout, differing by little, and one half a touch louder
    const peaks = computePeaks(audio(levels((bar) => (bar < 48 ? 0.8 : 0.9))));
    expect(peaks).toHaveLength(96);
    expect(peaks[0]).toBe(20);
    expect(peaks[95]).toBe(255);
  });

  it("is not moved by one stray loud sample", () => {
    const data = levels((bar) => (bar < 48 ? 0.2 : 0.4));
    data[0] = 1;
    const peaks = computePeaks(audio(data));
    expect(peaks[0]).toBeGreaterThan(peaks[1]);
    expect(peaks[95]).toBeGreaterThan(200);
  });

  it("takes every channel into account", () => {
    const peaks = computePeaks(audio(levels(() => 0), levels((bar) => (bar === 5 ? 0.5 : 0))));
    expect(peaks[5]).toBe(255);
    expect(peaks[6]).toBe(20);
  });

  it("is flat for silence and full for a track that never changes", () => {
    expect(computePeaks(audio([0, 0])).every((v) => v === 0)).toBe(true);
    expect(computePeaks(audio(levels(() => 0.5))).every((v) => v === 255)).toBe(true);
  });
});

describe("providePeaks", () => {
  beforeEach(() => useWaveforms.setState({}, true));
  afterEach(() => vi.restoreAllMocks());
  const peaks = new Uint8Array([1]);

  it("is pending while computing, then holds the outline, and computes once", async () => {
    const compute = vi.fn(async () => peaks);
    const first = providePeaks("a", compute);
    expect(useWaveforms.getState().a).toBe("pending");
    await Promise.all([first, providePeaks("a", compute)]);
    await providePeaks("a", compute);
    expect(useWaveforms.getState().a).toBe(peaks);
    expect(compute).toHaveBeenCalledOnce();
  });

  it("goes back to nothing on failure, so that it can be tried again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await providePeaks("a", () => Promise.reject(new Error("no")));
    expect(useWaveforms.getState().a).toBeUndefined();
    await providePeaks("a", async () => peaks);
    expect(useWaveforms.getState().a).toBe(peaks);
  });
});

describe("decoding", () => {
  afterEach(() => vi.unstubAllGlobals());
  const decoded = audio([1]);

  it("handles one track at a time, and carries on after one that cannot be read", async () => {
    let running = 0;
    let most = 0;
    vi.stubGlobal("OfflineAudioContext", class {
      async decodeAudioData(buffer: ArrayBuffer) {
        most = Math.max(most, ++running);
        await new Promise((r) => setTimeout(r, 1));
        running--;
        if (!buffer.byteLength) throw new Error("bad");
        return decoded;
      }
    });
    const results = await Promise.allSettled([0, 1, 1].map((n) => decodeAudio(new ArrayBuffer(n), 8000, () => n)));
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
    expect(most).toBe(1);
  });

});

describe("bufferTrack", () => {
  beforeEach(() => {
    useWaveforms.setState({}, true);
    bufferTrack(null);
  });
  afterEach(() => vi.unstubAllGlobals());
  const song = (id: string) => ({ id, duration: 200 }) as SongID3;
  const hanging = () => vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => new Promise(() => {}));

  function browser(connection = {}) {
    const fetch = hanging();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { userAgentData: {}, serviceWorker: { controller: {} }, connection });
    return fetch;
  }

  it("downloads the track that is on once, giving up the one before", () => {
    const fetch = browser();
    bufferTrack(song("a"));
    bufferTrack(song("a"));
    bufferTrack(song("b"));
    bufferTrack(null);
    expect(fetch.mock.calls.map(([url, init]) => [url, init.signal!.aborted])).toEqual([
      ["/api/reverb/stream?id=a", true],
      ["/api/reverb/stream?id=b", true],
    ]);
  });

  it("downloads nothing ahead when asked to save data", () => {
    const fetch = browser({ saveData: true });
    bufferTrack(song("a"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks less of a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(maxWaveformSeconds()).toBe(10 * 60);
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(maxWaveformSeconds()).toBe(20 * 60);
  });

  /** A track of eight one-byte pieces, and the lengths of what gets decoded of it. */
  function eightPieces(decode = async () => audio([1])) {
    browser().mockImplementation(async (_url, init) => {
      const at = Number(/\d+/.exec(new Headers(init.headers).get("range")!)![0]);
      await new Promise((r) => setTimeout(r, 1));
      return new Response("x", { status: 206, headers: { "x-rig-piece": "1", "content-range": `bytes ${at}-${at}/8` } });
    });
    const decoded: number[] = [];
    vi.stubGlobal("OfflineAudioContext", class {
      decodeAudioData = (buffer: ArrayBuffer) => { decoded.push(buffer.byteLength); return decode(); };
    });
    return decoded;
  }

  it("decodes what is here at the first piece, at each doubling, and at the end", async () => {
    const decoded = eightPieces();
    bufferTrack(song("a"));
    await vi.waitFor(() => expect(useWaveforms.getState().a).toBeInstanceOf(Uint8Array));
    expect(decoded).toEqual([1, 2, 4, 8]);
  });

  it("carries on past a start that cannot be decoded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let calls = 0;
    const decoded = eightPieces(async () => { if (!calls++) throw new Error("only artwork"); return audio([1]); });
    bufferTrack(song("a"));
    await vi.waitFor(() => expect(useWaveforms.getState().a).toBeInstanceOf(Uint8Array));
    expect(decoded).toEqual([1, 2, 4, 8]);
  });

  it("leaves the whole track to whoever has promised its samples", async () => {
    const decoded = eightPieces();
    const release = promiseSamples("/api/reverb/stream?id=a");
    bufferTrack(song("a"));
    await vi.waitFor(() => expect(useDownload.getState().fraction).toBe(1));
    await new Promise((r) => setTimeout(r, 5));
    release();
    expect(decoded).toEqual([1, 2, 4]);
  });

  it("decodes nothing of a long mix", async () => {
    const decoded = eightPieces();
    bufferTrack({ id: "a", duration: 3600 } as SongID3);
    await vi.waitFor(() => expect(useDownload.getState().fraction).toBe(1));
    expect(decoded).toEqual([]);
  });

  it("draws the outline once the last piece is in", async () => {
    browser().mockResolvedValue(new Response("abc", { status: 206, headers: { "x-rig-piece": "1", "content-range": "bytes 0-2/3" } }));
    vi.stubGlobal("OfflineAudioContext", class {
      decodeAudioData = async () => audio([1]);
    });
    bufferTrack(song("a"));
    await vi.waitFor(() => expect(useWaveforms.getState().a).toBeInstanceOf(Uint8Array));
    expect(useDownload.getState()).toEqual({ id: "a", fraction: 1 });
  });
});
