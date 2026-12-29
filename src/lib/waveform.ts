import { create } from "zustand";
import { DESKTOP_QUERY } from "@/hooks/use-media-query";
import { decodeAudio, getStoredPeaks, rmsOf, storePeaks } from "@/lib/normalize";
import { reverbApi } from "@/lib/reverb-api";
import {
  hasWholeSamples, keepSamples, SAMPLE_RATE, samplesWanted, stopSupplying, supplySamples,
} from "@/lib/track-analyser";
import { downloadTrack } from "@/lib/track-download";
import type { SongID3 } from "@/types/api";

/** Enough for the line across a desktop window. Shorter ones are drawn with fewer. */
export const BARS = 288;
/** Longer than this (a DJ mix) is too much to decode, the sooner on a phone; the line stays. */
export const maxWaveformSeconds = () => (globalThis.matchMedia?.(DESKTOP_QUERY).matches === false ? 10 : 20) * 60;

/** Per song id: how loud it is along the way, 0–255 (see `computePeaks`; `outline` makes bars of it), or "pending" while the track is fetched and read. */
export const useWaveforms = create<Partial<Record<string, Uint8Array | "pending">>>(() => ({}));

/** This share of the slices, the quietest, draw at the minimum height. */
const QUIET_SHARE = 0.05;
/** The least a slice stands, so that a quiet passage is still on the bar. */
const LOWEST = 0.08;
/** Above 1, pulls the middle down, which sets the loud passages apart. */
const CONTRAST = 1.3;

/** Each as a share of the way from the quietest few to the loudest. */
function spread(loudness: Float64Array): Float64Array {
  const sorted = loudness.slice().sort();
  const floor = sorted[Math.floor(sorted.length * QUIET_SHARE)];
  const top = sorted[sorted.length - 1];
  return loudness.map((v) => {
    if (!top) return 0;
    return top > floor ? Math.max(0, v - floor) / (top - floor) : 1;
  });
}

/** The heights, 0–255, of at most `count` bars. Spread anew, as an average of several slices differs less from the next. */
export function outline(peaks: Uint8Array, count: number): Uint8Array {
  const bars = Math.min(count, peaks.length);
  const from = (i: number) => Math.floor((i * peaks.length) / bars);
  const averages = Float64Array.from({ length: bars }, (_, i) => {
    const slice = peaks.subarray(from(i), from(i + 1));
    return slice.reduce((sum, v) => sum + v, 0) / slice.length;
  });
  return Uint8Array.from(spread(averages), (share) => Math.round(255 * (LOWEST + (1 - LOWEST) * share ** CONTRAST)));
}

/**
 * The average loudness (RMS) of each of `BARS` equal slices, 0–255 over the track's own range. The
 * single loudest sample of a slice would not do: nearly every slice of a mastered track reaches the
 * same peak.
 */
export function computePeaks(audio: Pick<AudioBuffer, "numberOfChannels" | "length" | "getChannelData">): Uint8Array {
  const squares = new Float64Array(BARS);
  const samples = new Uint32Array(BARS);
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const bar = Math.floor((i * BARS) / audio.length);
      squares[bar] += data[i] * data[i];
      samples[bar]++;
    }
  }
  // A clip shorter than the bars leaves some of them without a sample
  const loudness = squares.map((sum, i) => (samples[i] ? Math.sqrt(sum / samples[i]) : 0));
  return Uint8Array.from(spread(loudness), (share) => Math.round(255 * share));
}

export async function restorePeaks(songId: string): Promise<void> {
  const stored = await getStoredPeaks(songId);
  if (stored) useWaveforms.setState({ [songId]: stored });
}

/** Have `compute` make a song's outline, unless it is known or on its way. A failure leaves the plain line. */
export async function providePeaks(songId: string, compute: () => Promise<Uint8Array>): Promise<void> {
  if (useWaveforms.getState()[songId]) return;
  useWaveforms.setState({ [songId]: "pending" });
  try {
    let peaks = await getStoredPeaks(songId);
    if (!peaks) {
      peaks = await compute();
      storePeaks(songId, peaks);
    }
    useWaveforms.setState({ [songId]: peaks });
  } catch (e) {
    useWaveforms.setState({ [songId]: undefined });
    console.warn("no waveform", e);
  }
}

/** What one decoding of a whole track tells: its loudness, and its outline if none was stored. */
interface Reading {
  rms: number;
  peaks?: Uint8Array;
}

interface Entry {
  result: Promise<Reading>;
  done: boolean;
  check: () => void;
}

/** The last few, so that whoever asks after another does not decode the track again. */
const readings = new Map<string, Entry>();
const READINGS_KEPT = 4;

/**
 * Decode all of a track, once for everybody asking: the loudness measurement, the outline and the
 * visualiser, which gets the samples if it is reading them then. `check` throws once the track is not
 * wanted; the latest caller's counts.
 */
export function readTrack(song: SongID3, url: string, buffer: () => ArrayBuffer, check: () => void): Promise<Reading> {
  const last = readings.get(url);
  // Once done, it is decoded again only for a visualiser that was not there to take the samples
  if (last && (!last.done || hasWholeSamples(url) || !samplesWanted(url))) {
    last.check = check;
    return last.result;
  }

  const entry = { done: false, check } as Entry;
  const short = song.duration <= maxWaveformSeconds();
  entry.result = (async () => {
    const outline = short && !(await getStoredPeaks(song.id));
    return decodeAudio(buffer(), SAMPLE_RATE, (audio) => {
      if (short && samplesWanted(url)) keepSamples(url, audio, true);
      entry.done = true;
      return { rms: rmsOf(audio), peaks: outline ? computePeaks(audio) : undefined };
    }, () => entry.check());
  })();
  entry.result.catch(() => {
    if (readings.get(url) === entry) readings.delete(url);
  });
  readings.delete(url);
  readings.set(url, entry);
  for (const old of [...readings.keys()].slice(0, -READINGS_KEPT)) readings.delete(old);
  return entry.result;
}

/** How much of the track that is on has been downloaded ahead, 0–1. */
export const useDownload = create<{ id?: string; fraction: number }>(() => ({ fraction: 0 }));

let download: AbortController | undefined;

/**
 * Download the track that is on to its end, and decode all of it if it has no outline yet. What is here
 * is decoded for the visualiser only while that is being read. The next track (or none) gives up the last.
 */
export function bufferTrack(song: SongID3 | null): void {
  const id = song?.id;
  if (id === useDownload.getState().id) return;
  download?.abort();
  stopSupplying();
  useDownload.setState({ id, fraction: 0 });
  // The listener asked to spare their data
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!song || saving) return;

  download = new AbortController();
  const { signal } = download;
  const url = reverbApi.streamUrl(song.id);
  const tooLong = song.duration > maxWaveformSeconds();
  const check = () => signal.throwIfAborted();
  let soFar: (() => ArrayBuffer) | undefined;
  let fraction = 0;
  // The share of the file last decoded, so that it is read again only when there is twice as much
  let read = 0;
  let reading = false;
  if (!tooLong) supplySamples(url, () => {
    if (reading || !soFar || hasWholeSamples(url) || read === 1 || fraction < Math.min(1, read * 2)) return;
    read = fraction;
    reading = true;
    const decoded = fraction === 1
      // Samples not taken are to be decoded again when next read
      ? readTrack(song, url, soFar, check).then(() => { if (!hasWholeSamples(url)) read = 0; })
      : decodeAudio(soFar(), SAMPLE_RATE, (audio) => {
          if (samplesWanted(url)) keepSamples(url, audio);
          else read = 0;
        }, () => {
          check();
          // The page was hidden while this waited its turn
          if (!samplesWanted(url)) { read = 0; throw new Error("visualiser no longer read"); }
        });
    decoded
      // A start that is all tags and artwork holds no audio yet; a longer one is tried
      .catch((e) => { if (!signal.aborted) console.warn("track not decoded", e); })
      .finally(() => { reading = false; });
  });
  const track = downloadTrack(url, {
    signal,
    onProgress: (done, bytes) => {
      if (signal.aborted) return;
      fraction = done;
      soFar = bytes;
      useDownload.setState({ fraction });
    },
  });
  track.then((downloaded) => {
    if (!downloaded || signal.aborted || tooLong) return;
    return providePeaks(song.id, () => readTrack(song, url, downloaded.buffer, check).then(({ peaks }) => peaks!));
  }).catch((e) => {
    if (!signal.aborted) console.warn("track not downloaded ahead", e);
  });
}
