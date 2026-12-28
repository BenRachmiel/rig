import { create } from "zustand";
import { decodeAudio, fetchAudio, getStoredPeaks, storePeaks } from "@/lib/normalize";

const BARS = 96;
/** Low, to keep the decoded track small: only the outline is wanted. */
const PEAK_RATE = 8000;
/** Longer than this (a DJ mix) is too much to decode on a phone; the line stays. */
export const MAX_WAVEFORM_S = 20 * 60;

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
    if (!(e instanceof DOMException && e.name === "AbortError")) console.warn("no waveform", e);
  }
}

let download: AbortController | undefined;

/**
 * For the track the `<audio>` element is playing. It asks for the same range the element did, so the
 * browser's HTTP cache can answer, and the Range header keeps the service worker from storing a copy.
 * Only the newest is worth finishing: skipping through tracks must not pile up downloads.
 */
export async function fetchPeaks(url: string): Promise<Uint8Array> {
  download?.abort();
  download = new AbortController();
  const { buffer } = await fetchAudio(url, { headers: { Range: "bytes=0-" }, signal: download.signal });
  return decodeAudio(buffer, PEAK_RATE, computePeaks);
}
