/**
 * Whether a download by the page can be shared with the player: a service worker is in place in a
 * browser where it answers in pieces (Chromium only). Elsewhere it would be a second copy of the track.
 */
const isShared = () => "userAgentData" in navigator && !!navigator.serviceWorker?.controller;

export interface Track {
  /** The whole file, put together when first asked for. Decoding it detaches it, so decode it once. */
  buffer: () => ArrayBuffer;
}

interface Download {
  done: Promise<Track | null>;
  abort: AbortController;
  /** Callers who have not given up. */
  waiting: number;
  watching: Set<(fraction: number) => void>;
}

const downloads = new Map<string, Download>();

/**
 * A whole track, pieced together from the ranges the player also uses, so each byte crosses the network
 * once. Everybody asking while it runs shares it. Null where that cannot be had: this browser, a worker
 * from before pieces, or too large a file.
 */
export function downloadTrack(
  url: string,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<Track | null> {
  if (!isShared()) return Promise.resolve(null);
  let download = downloads.get(url);
  if (!download || download.abort.signal.aborted) {
    const next: Download = { done: Promise.resolve(null), abort: new AbortController(), waiting: 0, watching: new Set() };
    next.done = fetchPieces(url, next).finally(() => {
      if (downloads.get(url) === next) downloads.delete(url);
    });
    downloads.set(url, next);
    download = next;
  }
  return join(download, signal, onProgress);
}

/** One caller's view of a shared download, which stops only when every caller has given up. */
function join(download: Download, signal?: AbortSignal, onProgress?: (fraction: number) => void) {
  download.waiting++;
  if (onProgress) download.watching.add(onProgress);
  return new Promise<Track | null>((resolve, reject) => {
    const leave = () => {
      if (onProgress) download.watching.delete(onProgress);
      if (!--download.waiting) download.abort.abort();
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", leave, { once: true });
    download.done.then(resolve, reject).finally(() => signal?.removeEventListener("abort", leave));
  });
}

async function fetchPieces(url: string, { abort: { signal }, watching }: Download): Promise<Track | null> {
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  let total = 0;
  do {
    const res = await fetch(url, { headers: { Range: `bytes=${at}-` }, signal });
    if (res.status !== 206) throw new Error(`Audio fetch failed: ${res.status}`);
    if (!res.headers.has("x-rig-piece")) {
      await res.body?.cancel();
      return null;
    }
    const size = Number(res.headers.get("content-range")?.split("/")[1]);
    if (total && size !== total) throw new Error("Audio fetch failed: the file changed");
    total = size;
    const piece = new Uint8Array(await res.arrayBuffer());
    if (!piece.length) throw new Error("Audio fetch failed: empty range");
    pieces.push(piece);
    at += piece.length;
    watching.forEach((watch) => watch(at / total));
  } while (at < total);

  let whole: ArrayBuffer | undefined;
  return {
    buffer: () => {
      if (!whole) {
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const piece of pieces.splice(0)) {
          bytes.set(piece, offset);
          offset += piece.length;
        }
        whole = bytes.buffer;
      }
      return whole;
    },
  };
}
