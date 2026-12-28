import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createTrackAnalyser, keepSamples, samplesWanted, type Voice } from "./track-analyser";

const RATE = 32000;
const audio = (seconds: number, sample: (i: number) => number, rate = RATE, channels = 1) => {
  const data = Float32Array.from({ length: seconds * rate }, (_, i) => sample(i));
  return { numberOfChannels: channels, length: data.length, sampleRate: rate, getChannelData: () => data };
};
const level = (value: number, seconds = 2) => audio(seconds, () => value);

const element = (src: string, currentTime = 1, more = {}) =>
  ({ getAttribute: () => src, currentTime, paused: false, ended: false, seeking: false, readyState: 4, playbackRate: 1, ...more }) as unknown as HTMLMediaElement;

const live = {
  fftSize: 2048,
  smoothingTimeConstant: 0,
  minDecibels: -100,
  maxDecibels: -30,
  getByteTimeDomainData: vi.fn((out: Uint8Array) => out.fill(7)),
  getByteFrequencyData: vi.fn((out: Uint8Array) => out.fill(7)),
};

function setup(...voices: Voice[]) {
  const ctx = { sampleRate: 48000, baseLatency: 0, outputLatency: 0 };
  const scope = createTrackAnalyser(ctx as AudioContext, live as unknown as AnalyserNode, () => voices);
  const time = () => {
    const out = new Uint8Array(2048);
    scope.getByteTimeDomainData(out);
    return out;
  };
  const frequency = () => {
    const out = new Uint8Array(1024);
    scope.getByteFrequencyData(out);
    return out;
  };
  return { ctx, time, frequency };
}

let now = 0;
beforeEach(() => {
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => vi.restoreAllMocks());

describe("createTrackAnalyser", () => {
  it("draws from the kept samples at the element's position, at the gain it plays at", () => {
    keepSamples("a", audio(2, (i) => (i < RATE ? 0.5 : -0.5)));
    const el = element("a", 0.5);
    const { time } = setup({ el, level: 0.5 });
    expect(time()).toEqual(new Uint8Array(2048).fill(160));
    el.currentTime = 1.5;
    expect(time()).toEqual(new Uint8Array(2048).fill(96));
  });

  it("shows what is being heard, which is behind what the element has handed over", () => {
    keepSamples("a", audio(2, (i) => (i < RATE ? 0.5 : -0.5)));
    const { ctx, time } = setup({ el: element("a", 1.1), level: 1 });
    ctx.outputLatency = 0.2;
    expect(time()[2047]).toBe(192);
  });

  it.each([
    // 1.05 s in: counting both would still be in the half before
    ["the output latency alone, which counts the buffer already", 0.2, 0.1, 64],
    ["the base latency where there is no other", undefined, 0.3, 192],
  ])("allows for %s", (_, outputLatency, baseLatency, heard) => {
    keepSamples("a", audio(2, (i) => (i < RATE ? 0.5 : -0.5)));
    const { ctx, time } = setup({ el: element("a", 1.25), level: 1 });
    Object.assign(ctx, { outputLatency, baseLatency });
    expect(time()[2047]).toBe(heard);
  });

  it("wants the samples of what it reads, for as long as it goes on reading", () => {
    const { time } = setup({ el: element("read"), level: 1 }, { el: element("still", 1, { paused: true }), level: 1 });
    expect(samplesWanted("read")).toBe(false);
    time();
    expect([samplesWanted("read"), samplesWanted("still")]).toEqual([true, false]);
    now = 2000;
    expect(samplesWanted("read")).toBe(false);
  });

  it("is silent before the start of the track", () => {
    keepSamples("a", level(0.5));
    const out = setup({ el: element("a", 0.01), level: 1 }).time();
    expect([out[0], out[2047]]).toEqual([128, 192]);
  });

  it("mixes both halves of a crossfade and ignores what is silent or stopped", () => {
    keepSamples("a", level(0.5));
    keepSamples("b", level(0.25));
    const both = setup({ el: element("a"), level: 1 }, { el: element("b"), level: 1 });
    expect(both.time()[0]).toBe(224);
    const one = setup(
      { el: element("a"), level: 1 },
      { el: element("none"), level: 0 },
      { el: element("none", 1, { paused: true }), level: 1 },
    );
    expect(one.time()[0]).toBe(192);
  });

  it.each([
    ["nothing kept for one of the sounding", [element("a"), element("streamed")]],
    ["the decoded start not reaching the position", [element("a", 3)]],
    ["nothing sounding", [element("a", 1, { paused: true })]],
  ])("is the live analyser with %s", (_, elements) => {
    keepSamples("a", level(0.5));
    const { time, frequency } = setup(...elements.map((el) => ({ el, level: 1 })));
    expect(time()[0]).toBe(7);
    expect(frequency()[0]).toBe(7);
  });

  it("counts on between the player's steps, and follows a seek at once", () => {
    keepSamples("a", audio(4, (i) => i / (4 * RATE)));
    const el = element("a", 1);
    const { time } = setup({ el, level: 1 });
    const at = () => ((time()[2047] - 128) / 128) * 4;
    expect(at()).toBeCloseTo(1, 1);
    now = 100;
    expect(at()).toBeCloseTo(1.1, 1);
    el.currentTime = 3;
    expect(at()).toBeCloseTo(3, 1);
  });

  it("maps a tone to the decibel scale of an AnalyserNode", () => {
    // Bin 64 of a 2048 window at 48 kHz
    keepSamples("tone", audio(2, (i) => 0.01 * Math.sin((2 * Math.PI * 1500 * i) / 48000), 48000));
    const out = setup({ el: element("tone"), level: 1 }).frequency();
    // Amplitude 0.01 through a Blackman window: 0.01 * 0.42 / 2, or -53.6 dB
    expect(out[64]).toBeGreaterThanOrEqual(168);
    expect(out[64]).toBeLessThanOrEqual(170);
    expect(out[200]).toBe(0);
  });
});

describe("keepSamples", () => {
  const sounding = (src: string) => setup({ el: element(src, 1), level: 1 }).time()[0];

  it("mixes down to one channel", () => {
    const left = new Float32Array(2 * RATE).fill(0.5);
    const right = new Float32Array(2 * RATE);
    keepSamples("stereo", { ...level(0), numberOfChannels: 2, getChannelData: (i) => (i ? right : left) });
    expect(sounding("stereo")).toBe(160);
  });

  it("does not replace a longer decoding with a shorter one", () => {
    keepSamples("a", level(0.5, 3));
    keepSamples("a", level(0.25, 2));
    expect(sounding("a")).toBe(192);
  });

  it("holds only the last two tracks", () => {
    for (const src of ["a", "b", "c"]) keepSamples(src, level(0.5));
    expect(["a", "b", "c"].map(sounding)).toEqual([7, 192, 192]);
  });
});
