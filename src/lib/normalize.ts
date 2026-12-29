import { SAMPLE_RATE } from "@/lib/track-analyser";
import { downloadTrack } from "@/lib/track-download";
import type { ReplayGain } from "@/types/api";

const DB_NAME = "reverb-meta";
const STORE_NAME = "normalization";
const DB_VERSION = 1;

/** Target RMS in linear amplitude (~-18 dBFS) */
const TARGET_RMS = 0.125;
const GAIN_MIN = 0.25;
const GAIN_MAX = 4.0;
const clampGain = (g: number) => Math.min(GAIN_MAX, Math.max(GAIN_MIN, g));

interface NormEntry {
  /** The store's key: a gain cache key, or that of `outlineKey`. */
  songId: string;
  gainValue?: number;
  peaks?: Uint8Array;
  cachedAt: number;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "songId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readEntry(songId: string): Promise<NormEntry | undefined> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(songId);
      req.onsuccess = () => resolve(req.result as NormEntry | undefined);
      req.onerror = () => resolve(undefined);
    });
  } catch {
    return undefined;
  }
}

async function writeEntry(entry: Omit<NormEntry, "cachedAt">): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put({ ...entry, cachedAt: Date.now() });
  } catch {
    // Best-effort storage.
  }
}

/** Retrieve pre-computed gain for a song. Returns null if not computed. */
export const getStoredGain = async (songId: string): Promise<number | null> =>
  (await readEntry(songId))?.gainValue ?? null;

/** Store pre-computed gain for a song. */
const storeGain = (songId: string, gainValue: number) => writeEntry({ songId, gainValue });

/** Named for how many bars there are: those under `:outline` had fewer. */
const outlineKey = (songId: string) => `${songId}:outline-288`;

export const getStoredPeaks = async (songId: string) => (await readEntry(outlineKey(songId)))?.peaks;

export const storePeaks = (songId: string, peaks: Uint8Array) => writeEntry({ songId: outlineKey(songId), peaks });

let decoding: Promise<unknown> = Promise.resolve();

/**
 * Decoded PCM, at most one track at a time: a few minutes of it is tens of megabytes.
 * `check` throws when the track is no longer wanted, before it is decoded or used.
 */
export function decodeAudio<T>(
  buffer: ArrayBuffer,
  sampleRate: number,
  use: (audio: AudioBuffer) => T,
  check?: () => void,
): Promise<T> {
  const run = decoding.then(async () => {
    check?.();
    const audio = await new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(buffer);
    check?.();
    return use(audio);
  });
  decoding = run.catch(() => {});
  return run;
}

export function rmsOf(audio: AudioBuffer): number {
  let sumSq = 0;
  let totalSamples = 0;
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      sumSq += data[i] * data[i];
    }
    totalSamples += data.length;
  }
  return Math.sqrt(sumSq / totalSamples);
}

/** The stored gain, else the one for the loudness `measure` finds, which is stored. */
async function gainFromRms(cacheKey: string, measure: () => Promise<number>): Promise<number> {
  const existing = await getStoredGain(cacheKey);
  if (existing !== null) return existing;

  try {
    const rms = await measure();
    if (rms < 0.0001) {
      await storeGain(cacheKey, 1);
      return 1;
    }

    const gain = clampGain(TARGET_RMS / rms);
    await storeGain(cacheKey, gain);
    return gain;
  } catch {
    // Not stored: a failed decode should be retried next time
    return 1;
  }
}

/**
 * Compute normalization gain from an ArrayBuffer of audio data.
 * `onDecoded` sees the PCM before it is dropped, so that nothing decodes it twice.
 */
export function computeGainFromBuffer(
  cacheKey: string,
  buffer: ArrayBuffer,
  onDecoded?: (audio: AudioBuffer) => void,
  check?: () => void,
): Promise<number> {
  return gainFromRms(cacheKey, () => decodeAudio(buffer, SAMPLE_RATE, (audio) => {
    onDecoded?.(audio);
    return rmsOf(audio);
  }, check));
}

/**
 * Linear gain from a song's ReplayGain track values, or null when it has none.
 * Limited by the peak so normalization never pushes the track into clipping.
 */
export function gainFromReplayGain(rg: ReplayGain | undefined): number | null {
  if (rg?.trackGain === undefined) return null;
  const gain = 10 ** (rg.trackGain / 20);
  const ceiling = rg.trackPeak ? 1 / rg.trackPeak : Infinity;
  return clampGain(Math.min(gain, ceiling));
}

/** Download a whole track and measure its gain; for tracks with no ReplayGain and no stored value. */
export async function measureGain(
  cacheKey: string,
  url: string,
  measure: (buffer: () => ArrayBuffer) => Promise<number>,
): Promise<number> {
  // Shared with playback where it can be, so the track is not downloaded again
  let buffer = (await downloadTrack(url))?.buffer;
  if (!buffer) {
    const fetched = (await fetchAudio(url)).buffer;
    buffer = () => fetched;
  }
  return gainFromRms(cacheKey, () => measure(buffer));
}

/** Cache key for normalization: clip segments get a separate key from full songs. */
export function normCacheKey(songId: string, isClip: boolean): string {
  return isClip ? `${songId}:clip` : songId;
}

/** Download a whole track, or throw. */
export async function fetchAudio(url: string, init?: RequestInit): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  // Caching and expiry belong to the service worker (public/sw.js)
  const res = await fetch(url, init);
  const contentType = res.headers.get("content-type") ?? "audio/mpeg";
  // preamp sends errors with status 200, so the type has to be checked too
  if (!res.ok || !/^audio\/|octet-stream/.test(contentType)) {
    throw new Error(`Audio fetch failed: ${res.status} ${contentType}`);
  }
  return { buffer: await res.arrayBuffer(), contentType };
}

/**
 * Fetch audio as ArrayBuffer (single download). Returns both the buffer
 * (for normalization) and a blob URL (for the <audio> element).
 */
export async function fetchAudioBuffer(url: string): Promise<{ buffer: ArrayBuffer; blobUrl: string }> {
  const { buffer, contentType } = await fetchAudio(url);
  const blobUrl = URL.createObjectURL(new Blob([buffer], { type: contentType }));
  return { buffer, blobUrl };
}
