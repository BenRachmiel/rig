import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { BARS, bufferTrack, computePeaks, maxWaveformSeconds, outline, providePeaks, readTrack, useDownload, useWaveforms } from "./waveform";
import { decodeAudio, getStoredPeaks } from "./normalize";
import { createTrackAnalyser, hasWholeSamples } from "./track-analyser";
import type { SongID3 } from "@/types/api";

// jsdom has no IndexedDB, so nothing is stored unless a test says so
vi.mock("./normalize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./normalize")>()),
  getStoredPeaks: vi.fn(async () => undefined),
}));

/** Have the visualiser read the sound of `src` once, as a frame does. */
function readVisualiser(src: string) {
  const el = { getAttribute: () => src, currentTime: 0, paused: false, ended: false, seeking: false, readyState: 4 };
  const live = { fftSize: 2048, getByteTimeDomainData: () => {} };
  createTrackAnalyser(
    { sampleRate: 48000 } as AudioContext,
    live as unknown as AnalyserNode,
    () => [{ el: el as unknown as HTMLMediaElement, level: 1 }],
  ).getByteTimeDomainData(new Uint8Array(2048));
}

const audio = (...channels: number[][]) => ({
  sampleRate: 32000,
  numberOfChannels: channels.length,
  length: channels[0].length,
  getChannelData: (i: number) => Float32Array.from(channels[i]),
});

describe("computePeaks", () => {
  /** A track in 96 stretches of one level each, with ten samples to a bar. */
  const levels = (of: (bar: number) => number) => Array.from({ length: BARS * 10 }, (_, i) => of(Math.floor((i * 96) / (BARS * 10))));

  it("stretches the average loudness of the slices over the track's own range", () => {
    // Loud material throughout, differing by little, and one half a touch louder
    const peaks = computePeaks(audio(levels((bar) => (bar < 48 ? 0.8 : 0.9))));
    expect(peaks).toHaveLength(BARS);
    expect(peaks[0]).toBe(0);
    expect(peaks[BARS - 1]).toBe(255);
  });

  it("is not moved by one stray loud sample", () => {
    const data = levels((bar) => (bar < 48 ? 0.2 : 0.4));
    data[0] = 1;
    const peaks = computePeaks(audio(data));
    expect(peaks[0]).toBeGreaterThan(peaks[1]);
    expect(peaks[BARS - 1]).toBeGreaterThan(200);
  });

  it("takes every channel into account", () => {
    const peaks = computePeaks(audio(levels(() => 0), levels((bar) => (bar === 5 ? 0.5 : 0))));
    expect(peaks[(5 * BARS) / 96]).toBe(255);
    expect(peaks[(6 * BARS) / 96]).toBe(0);
  });

  it("is flat for silence and full for a track that never changes", () => {
    expect(computePeaks(audio([0, 0])).every((v) => v === 0)).toBe(true);
    expect(computePeaks(audio(levels(() => 0.5))).every((v) => v === 255)).toBe(true);
  });
});

describe("outline", () => {
  it("spreads the averages over the whole height, so that fewer bars differ as much as many", () => {
    // Every three slices are about as loud as the next three
    const peaks = Uint8Array.of(0, 255, 120, 0, 255, 150, 0, 255, 180);
    expect([...outline(peaks, 3)]).toEqual([20, 116, 255]);
  });

  it("makes up no bars there are none for", () => {
    expect([...outline(Uint8Array.of(0, 255), 9)]).toEqual([20, 255]);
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

  it("decodes nothing of what is no longer wanted by its turn", async () => {
    const decode = vi.fn(async () => decoded);
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = decode; });
    const skipped = () => { throw new Error("skipped"); };
    await expect(decodeAudio(new ArrayBuffer(1), 8000, () => 1, skipped)).rejects.toThrow("skipped");
    expect(decode).not.toHaveBeenCalled();
  });

  it("is one decoding of a track for everybody, and keeps its samples only for a visualiser", async () => {
    const decode = vi.fn(async () => audio([1]));
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = decode; });
    const song = { id: "shared", duration: 200 } as SongID3;
    const read = () => readTrack(song, "shared", () => new ArrayBuffer(1), () => {});
    const [first, second] = await Promise.all([read(), read()]);
    expect(second).toBe(first);
    await read();
    expect(decode).toHaveBeenCalledOnce();
    expect(hasWholeSamples("shared")).toBe(false);
    readVisualiser("shared");
    await read();
    expect(decode).toHaveBeenCalledTimes(2);
    expect(hasWholeSamples("shared")).toBe(true);
  });
});

describe("bufferTrack", () => {
  beforeEach(() => {
    useWaveforms.setState({}, true);
    bufferTrack(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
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

  /** Read the visualiser at every piece that arrives, as with the page in view. */
  function watching(id: string) {
    return useDownload.subscribe(() => readVisualiser(`/api/reverb/stream?id=${id}`));
  }
  const downloaded = () => vi.waitFor(() => expect(useDownload.getState().fraction).toBe(1));
  const settled = () => new Promise((r) => setTimeout(r, 5));

  it("decodes what is here at the first piece, at each doubling, and at the end, while watched", async () => {
    const decoded = eightPieces();
    const stop = watching("watched");
    bufferTrack(song("watched"));
    await vi.waitFor(() => expect(useWaveforms.getState().watched).toBeInstanceOf(Uint8Array));
    stop();
    expect(decoded).toEqual([1, 2, 4, 8]);
  });

  it("carries on past a start that cannot be decoded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let calls = 0;
    const decoded = eightPieces(async () => { if (!calls++) throw new Error("only artwork"); return audio([1]); });
    const stop = watching("artwork");
    bufferTrack(song("artwork"));
    await vi.waitFor(() => expect(useWaveforms.getState().artwork).toBeInstanceOf(Uint8Array));
    stop();
    expect(decoded).toEqual([1, 2, 4, 8]);
  });

  it("decodes only for the outline while nothing reads the visualiser", async () => {
    const decoded = eightPieces();
    bufferTrack(song("hidden"));
    await vi.waitFor(() => expect(useWaveforms.getState().hidden).toBeInstanceOf(Uint8Array));
    expect(decoded).toEqual([8]);
    expect(hasWholeSamples("/api/reverb/stream?id=hidden")).toBe(false);
  });

  it("decodes nothing with the outline stored, until the visualiser is read, once", async () => {
    vi.mocked(getStoredPeaks).mockResolvedValueOnce(new Uint8Array([1]));
    const decoded = eightPieces();
    bufferTrack(song("stored"));
    await downloaded();
    await settled();
    expect(decoded).toEqual([]);
    for (let frame = 0; frame < 3; frame++) {
      readVisualiser("/api/reverb/stream?id=stored");
      await settled();
    }
    expect(decoded).toEqual([8]);
    expect(hasWholeSamples("/api/reverb/stream?id=stored")).toBe(true);
  });

  it("decodes nothing for a visualiser that is gone by the time of its turn", async () => {
    vi.mocked(getStoredPeaks).mockResolvedValueOnce(new Uint8Array([1]));
    const decoded = eightPieces();
    bufferTrack(song("gone"));
    await downloaded();
    await settled();
    let release!: () => void;
    const busy = decodeAudio(new ArrayBuffer(8), 8000, () => new Promise<void>((r) => { release = r; }));
    readVisualiser("/api/reverb/stream?id=gone");
    bufferTrack(null);
    await settled();
    release();
    await busy;
    await settled();
    expect(decoded).toEqual([8]);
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
