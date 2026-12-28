import { create } from "zustand";
import { DESKTOP_QUERY } from "@/hooks/use-media-query";
import { decodeAudio, getStoredPeaks, storePeaks } from "@/lib/normalize";
import { reverbApi } from "@/lib/reverb-api";
import { downloadTrack } from "@/lib/track-download";
import type { SongID3 } from "@/types/api";

export const BARS = 96;
/** Low, to keep the decoded track small: only the outline is wanted. */
const PEAK_RATE = 8000;
/** Longer than this (a DJ mix) is too much to decode, the sooner on a phone; the line stays. */
export const maxWaveformSeconds = () => (globalThis.matchMedia?.(DESKTOP_QUERY).matches === false ? 10 : 20) * 60;

/** Per song id: its outline, 0–255 per bar, or "pending" while the track is fetched and read. */
export const useWaveforms = create<Partial<Record<string, Uint8Array | "pending">>>(() => ({}));

/** The loudest sample in each of `BARS` equal slices, scaled so that the loudest slice is 255. */
export function computePeaks(audio: Pick<AudioBuffer, "numberOfChannels" | "length" | "getChannelData">): Uint8Array {
  const peaks = new Float32Array(BARS);
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const bar = Math.floor((i * BARS) / audio.length);
      const v = Math.abs(data[i]);
      if (v > peaks[bar]) peaks[bar] = v;
    }
  }
  const max = peaks.reduce((m, v) => Math.max(m, v), 0) || 1;
  return Uint8Array.from(peaks, (v) => Math.round((v / max) * 255));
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
 * Download the track that is on to its end, then draw its outline from those bytes. The next track
 * (or none) gives up the last one.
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
  const track = downloadTrack(reverbApi.streamUrl(song.id), {
    signal,
    onProgress: (fraction) => { if (!signal.aborted) useDownload.setState({ fraction }); },
  });
  track.then((downloaded) => {
    if (!downloaded || signal.aborted || song.duration > maxWaveformSeconds()) return;
    return providePeaks(song.id, () => decodeAudio(downloaded.buffer(), PEAK_RATE, computePeaks));
  }).catch((e) => {
    if (!signal.aborted) console.warn("track not downloaded ahead", e);
  });
}
