/**
 * The visualiser drawn from the decoded track at the player's position, not from the sound as it passes:
 * the context's large buffers on Android (see use-audio-engine.ts) make a live AnalyserNode coarse.
 */

/** Holds up to 16 kHz, about where an MP3 stops, in less memory than the usual rates. */
export const SAMPLE_RATE = 32000;
/** The one sounding and the one it takes over from or gives way to. */
const KEPT = 2;
/** A level below this is not heard. */
const SILENT = 0.01;
/** How long after a read what sounded then is still worth decoding: frames stop with the screen off. */
const WANTED_MS = 1000;
/** The player's position moves in steps, so it is counted on between them and set right this gently. */
const CATCH_UP = 0.05;
/** Further out than this is a seek or a stall, not a step. */
const DRIFT_S = 0.25;

interface Samples {
  /** Mono, to keep it small. */
  data: Int16Array;
  rate: number;
  /** All of the track, not only its start. */
  whole: boolean;
}

const kept = new Map<string, Samples>();

/** What the visualiser last read, and when. */
let wanted = { srcs: new Set<string>(), at: -Infinity };

/** Whether the visualiser is being read for `src`: decoding for it is for nothing otherwise. */
export const samplesWanted = (src: string) => wanted.srcs.has(src) && performance.now() - wanted.at < WANTED_MS;

let supplier: { src: string; supply: () => void } | undefined;

/** Have `supply` called on each read of `src`, to decode it as it is wanted. It replaces the one before. */
export function supplySamples(src: string, supply: () => void): void {
  supplier = { src, supply };
}

export const stopSupplying = () => { supplier = undefined; };

export const hasWholeSamples = (src: string) => !!kept.get(src)?.whole;

/** Keep the decoded audio of the start, or all, of what an element plays from `src`. */
export function keepSamples(
  src: string,
  audio: Pick<AudioBuffer, "numberOfChannels" | "length" | "sampleRate" | "getChannelData">,
  whole = false,
): void {
  // A shorter prefix, decoded again, does not replace a longer one
  let samples = kept.get(src);
  if (!samples || samples.data.length / samples.rate < audio.length / audio.sampleRate) {
    // Written out for two channels: this runs on the main thread over millions of samples
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
    const data = new Int16Array(audio.length);
    for (let i = 0; i < data.length; i++) {
      const v = (left[i] + right[i]) * 16384;
      data[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
    }
    samples = { data, rate: audio.sampleRate, whole };
  }
  samples.whole ||= whole;
  kept.delete(src);
  kept.set(src, samples);
  for (const old of [...kept.keys()].slice(0, -KEPT)) kept.delete(old);
}

/** What the visualiser reads of an AnalyserNode. */
export type Scope = Pick<AnalyserNode, "fftSize" | "getByteTimeDomainData" | "getByteFrequencyData">;

export interface Voice {
  el: HTMLMediaElement;
  /** The gain between the element and the analyser. */
  level: number;
}

const srcOf = (el: HTMLMediaElement) => el.getAttribute("src") ?? "";

/** In-place radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const step = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const cos = Math.cos(step * k);
      const sin = Math.sin(step * k);
      for (let a = k; a < n; a += size) {
        const b = a + size / 2;
        const x = re[b] * cos - im[b] * sin;
        const y = re[b] * sin + im[b] * cos;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/**
 * Stands in for `live`, giving the same window of audio and the same spectrum from the kept samples.
 * Where any of what is sounding has none (not decoded that far, a long mix, a streamed clip), it is `live`.
 */
export function createTrackAnalyser(ctx: AudioContext, live: AnalyserNode, voices: () => Voice[]): Scope {
  const size = live.fftSize;
  const frame = new Float32Array(size);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const spectrum = new Float32Array(size / 2);
  const blackman = Float32Array.from({ length: size }, (_, i) => {
    const t = (2 * Math.PI * i) / size;
    return 0.42 - 0.5 * Math.cos(t) + 0.08 * Math.cos(2 * t);
  });
  const clocks = new WeakMap<HTMLMediaElement, { src: string; at: number; now: number }>();

  /** Where the element is, moving evenly from one call to the next. */
  function positionOf(el: HTMLMediaElement, src: string): number {
    const now = performance.now();
    const clock = clocks.get(el);
    let at = el.currentTime;
    // HAVE_FUTURE_DATA: below it the element is not advancing
    if (clock && clock.src === src && !el.seeking && el.readyState >= 3) {
      const counted = clock.at + ((now - clock.now) / 1000) * el.playbackRate;
      if (Math.abs(at - counted) < DRIFT_S) at = counted + (at - counted) * CATCH_UP;
    }
    clocks.set(el, { src, at, now });
    return at;
  }

  /** Add to `frame` what is being heard of one element: false if its samples do not reach there. */
  function add({ el, level }: Voice): boolean {
    const src = srcOf(el);
    const samples = kept.get(src);
    if (!samples) return false;
    const { data, rate } = samples;
    // What the element has handed over is heard this much later. Chromium's outputLatency already counts
    // the callback buffer that baseLatency is, so that one only stands in where the other is missing
    const latency = ctx.outputLatency || ctx.baseLatency || 0;
    const step = rate / ctx.sampleRate;
    const start = (positionOf(el, src) - latency) * rate - size * step;
    if (start + size * step > data.length) return false;
    const scale = level / 32768;
    for (let i = Math.max(0, Math.ceil(-start / step)); i < size; i++) {
      const x = start + i * step;
      const j = x | 0;
      const t = x - j;
      // Cubic (Catmull-Rom): a straight line between samples dulls the top of the spectrum
      const b = data[j];
      const a = data[j - 1] ?? b;
      const c = data[j + 1] ?? b;
      const d = data[j + 2] ?? c;
      frame[i] += (b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))) * scale;
    }
    return true;
  }

  function read(): boolean {
    const sounding = voices().filter(({ el, level }) => !el.paused && !el.ended && level > SILENT);
    wanted = { srcs: new Set(sounding.map(({ el }) => srcOf(el))), at: performance.now() };
    if (supplier && wanted.srcs.has(supplier.src)) supplier.supply();
    frame.fill(0);
    return sounding.length > 0 && sounding.every(add);
  }

  return {
    fftSize: size,
    getByteTimeDomainData(out) {
      if (!read()) return live.getByteTimeDomainData(out);
      for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, 128 * (1 + frame[i])));
    },
    // As the Web Audio specification has AnalyserNode do it
    getByteFrequencyData(out) {
      if (!read()) return live.getByteFrequencyData(out);
      for (let i = 0; i < size; i++) re[i] = frame[i] * blackman[i];
      im.fill(0);
      fft(re, im);
      const { smoothingTimeConstant: smoothing, minDecibels, maxDecibels } = live;
      for (let k = 0; k < out.length; k++) {
        spectrum[k] = smoothing * spectrum[k] + (1 - smoothing) * (Math.hypot(re[k], im[k]) / size);
        const db = 20 * Math.log10(spectrum[k]);
        out[k] = Math.max(0, Math.min(255, (255 / (maxDecibels - minDecibels)) * (db - minDecibels)));
      }
    },
  };
}
