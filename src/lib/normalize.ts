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
  songId: string;
  gainValue: number;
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

/** Retrieve pre-computed gain for a song. Returns null if not computed. */
export async function getStoredGain(songId: string): Promise<number | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(songId);
      req.onsuccess = () => {
        const entry = req.result as NormEntry | undefined;
        resolve(entry?.gainValue ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** Store pre-computed gain for a song. */
async function storeGain(songId: string, gainValue: number): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const entry: NormEntry = { songId, gainValue, cachedAt: Date.now() };
    store.put(entry);
  } catch {
    // Best-effort storage.
  }
}

/**
 * Compute normalization gain from an ArrayBuffer of audio data.
 * Decodes to PCM and measures RMS. Stores result in IndexedDB.
 */
export async function computeGainFromBuffer(
  cacheKey: string,
  buffer: ArrayBuffer,
): Promise<number> {
  const existing = await getStoredGain(cacheKey);
  if (existing !== null) return existing;

  try {
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const audioBuffer = await ctx.decodeAudioData(buffer);

    let sumSq = 0;
    let totalSamples = 0;
    for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
      const data = audioBuffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        sumSq += data[i] * data[i];
      }
      totalSamples += data.length;
    }

    const rms = Math.sqrt(sumSq / totalSamples);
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
export async function measureGain(cacheKey: string, url: string): Promise<number> {
  const { buffer, blobUrl } = await fetchAudioBuffer(url);
  URL.revokeObjectURL(blobUrl);
  return computeGainFromBuffer(cacheKey, buffer);
}

/** Cache key for normalization: clip segments get a separate key from full songs. */
export function normCacheKey(songId: string, isClip: boolean): string {
  return isClip ? `${songId}:clip` : songId;
}

/**
 * Fetch audio as ArrayBuffer (single download). Returns both the buffer
 * (for normalization) and a blob URL (for the <audio> element).
 */
export async function fetchAudioBuffer(url: string): Promise<{ buffer: ArrayBuffer; blobUrl: string }> {
  // Caching and expiry belong to the service worker (public/sw.js)
  const res = await fetch(url);
  const contentType = res.headers.get("content-type") ?? "audio/mpeg";
  // preamp sends errors with status 200, so the type has to be checked too
  if (!res.ok || !/^audio\/|octet-stream/.test(contentType)) {
    throw new Error(`Audio fetch failed: ${res.status} ${contentType}`);
  }
  const buffer = await res.arrayBuffer();
  const blobUrl = URL.createObjectURL(new Blob([buffer], { type: contentType }));
  return { buffer, blobUrl };
}
