import { create } from "zustand";
import { DESKTOP_QUERY } from "@/hooks/use-media-query";
import { decodeAudio, getStoredPeaks, storePeaks } from "@/lib/normalize";
import { reverbApi } from "@/lib/reverb-api";
import { keepSamples, SAMPLE_RATE, samplesPromised } from "@/lib/track-analyser";
import { downloadTrack } from "@/lib/track-download";
import type { SongID3 } from "@/types/api";

export const BARS = 96;
/** Longer than this (a DJ mix) is too much to decode, the sooner on a phone; the line stays. */
export const maxWaveformSeconds = () => (globalThis.matchMedia?.(DESKTOP_QUERY).matches === false ? 10 : 20) * 60;

/** Per song id: its outline, 0–255 per bar, or "pending" while the track is fetched and read. */
export const useWaveforms = create<Partial<Record<string, Uint8Array | "pending">>>(() => ({}));

/** This share of the slices, the quietest, draw at the minimum height. */
const QUIET_SHARE = 0.05;
/** The least a slice stands, so that a quiet passage is still on the bar. */
const LOWEST = 0.08;
/** Above 1, pulls the middle down, which sets the loud passages apart. */
const CONTRAST = 1.3;

/**
 * The average loudness (RMS) of each of `BARS` equal slices, stretched over the track's own range so
 * that the loudest is 255 and the quietest few stand low. The single loudest sample of a slice would
 * not do: nearly every slice of a mastered track reaches the same peak.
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
  const sorted = loudness.slice().sort();
  const floor = sorted[Math.floor(BARS * QUIET_SHARE)];
  const top = sorted[BARS - 1];
  return Uint8Array.from(loudness, (v) => {
    if (!top) return 0;
    const share = top > floor ? Math.max(0, v - floor) / (top - floor) : 1;
    return Math.round(255 * (LOWEST + (1 - LOWEST) * share ** CONTRAST));
  });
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

/** How much of the track that is on has been downloaded ahead, 0–1. */
export const useDownload = create<{ id?: string; fraction: number }>(() => ({ fraction: 0 }));

let download: AbortController | undefined;

/**
 * Download the track that is on to its end, decoding what is here for the visualiser on the way, and
 * the whole of it for that and the outline. The next track (or none) gives up the last one.
 */
export function bufferTrack(song: SongID3 | null): void {
  const id = song?.id;
  if (id === useDownload.getState().id) return;
  download?.abort();
  useDownload.setState({ id, fraction: 0 });
  // The listener asked to spare their data
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!song || saving) return;

  download = new AbortController();
  const { signal } = download;
  const url = reverbApi.streamUrl(song.id);
  const tooLong = song.duration > maxWaveformSeconds();
  // The share of the file last decoded, so that it is read again only when there is twice as much
  let read = 0;
  let reading = false;
  const track = downloadTrack(url, {
    signal,
    onProgress: (fraction, soFar) => {
      if (signal.aborted) return;
      useDownload.setState({ fraction });
      if (tooLong || reading || fraction === 1 || fraction < read * 2) return;
      read = fraction;
      reading = true;
      decodeAudio(soFar(), SAMPLE_RATE, (audio) => { if (!signal.aborted) keepSamples(url, audio); })
        // A start that is all tags and artwork holds no audio yet; a longer one is tried
        .catch((e) => console.warn("start of track not decoded", e))
        .finally(() => { reading = false; });
    },
  });
  track.then((downloaded) => {
    // Measuring its loudness decodes the whole track, for the visualiser and the outline too
    if (!downloaded || signal.aborted || tooLong || samplesPromised(url)) return;
    let peaks: Uint8Array;
    const decoded = decodeAudio(downloaded.buffer(), SAMPLE_RATE, (audio) => {
      keepSamples(url, audio);
      peaks = computePeaks(audio);
    });
    return Promise.all([decoded, providePeaks(song.id, () => decoded.then(() => peaks))]);
  }).catch((e) => {
    if (!signal.aborted) console.warn("track not downloaded ahead", e);
  });
}
