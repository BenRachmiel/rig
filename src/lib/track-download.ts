/** Larger files are left to stream; the service worker (public/sw.js) draws the same line. */
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;

/**
 * Whether a download by the page is shared with the player: the service worker is in place and
 * answering in pieces (Chromium only). Elsewhere it would be a second copy of the track.
 */
const isShared = () => "userAgentData" in navigator && !!navigator.serviceWorker?.controller;

/**
 * A whole track, pieced together from the ranges the player also uses, so each byte crosses the network
 * once. Null where that cannot be had: this browser, or too large a file.
 */
export async function downloadTrack(
  url: string,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<ArrayBuffer | null> {
  if (!isShared()) return null;
  let track: Uint8Array<ArrayBuffer> | undefined;
  let at = 0;
  do {
    const res = await fetch(url, { headers: { Range: `bytes=${at}-` }, signal });
    const total = Number(res.headers.get("content-range")?.split("/")[1]);
    if (res.status !== 206 || !total) throw new Error(`Audio fetch failed: ${res.status}`);
    if (total > MAX_DOWNLOAD_BYTES) {
      await res.body?.cancel();
      return null;
    }
    track ??= new Uint8Array(total);
    const piece = new Uint8Array(await res.arrayBuffer());
    if (!piece.length) throw new Error("Audio fetch failed: empty range");
    track.set(piece, at);
    at += piece.length;
    onProgress?.(at / total);
  } while (at < track.length);
  return track.buffer;
}
