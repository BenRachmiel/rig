const AUDIO_CACHE = "reverb-audio-v2";
const META_CACHE = "reverb-meta-v1";
const CHUNK_CACHE = "reverb-chunks-v1";

// Bounds on the audio cache: size on the device, and how long a replaced file can linger.
const MAX_AUDIO_ENTRIES = 100;
// One per distinct search or album
const MAX_META_ENTRIES = 200;
const MAX_AUDIO_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CACHED_AT = "x-cached-at";

// Whole tracks are answered a piece at a time and the pieces kept, so that what the page downloads
// ahead (src/lib/track-download.ts) is what the player hears, fetched once.
const CHUNK_BYTES = 1024 * 1024;
const MAX_CHUNKED_BYTES = 64 * 1024 * 1024;
// The track that is on, the one coming up and the one before
const MAX_CHUNKED_TRACKS = 3;
const CHUNK_ATTEMPTS = 3;
const RETRY_MS = 500;
// Chromium resumes a media response that stops short of the end. Other engines are not known to,
// so they stream as they always have.
const CHUNKING = "userAgentData" in self.navigator;

// Endpoints that serve binary audio data — cache-first strategy.
const AUDIO_PATHS = ["/api/reverb/stream"];

// Metadata endpoints — network-first with cache fallback.
const META_PATHS = [
  // Prefix match: covers getArtists too
  "/api/reverb/getArtist",
  "/api/reverb/getAlbum",
  "/api/reverb/getRandomSongs",
  "/api/reverb/search3",
  "/api/reverb/getLyricsBySongId",
];

// A new worker waits until the old one's pages are gone: swapping workers under a playing track would
// mix their answers in one stream, which the player cannot survive. Nothing here may depend on a
// page being controlled from its first load.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => ![AUDIO_CACHE, META_CACHE, CHUNK_CACHE].includes(k))
            .map((k) => caches.delete(k)),
        ),
      ),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const path = url.pathname;

  if (AUDIO_PATHS.some((p) => path.startsWith(p))) {
    if (!e.request.headers.has("Range")) e.respondWith(audioCacheFirst(e.request));
    // Clips are slices the server cuts, and are left to the browser
    else if (CHUNKING && !url.searchParams.has("startTime")) e.respondWith(chunkedRange(e.request));
    return;
  }

  if (META_PATHS.some((p) => path.startsWith(p))) {
    e.respondWith(networkFirstMeta(e.request));
    return;
  }

  // All other requests — pass through.
});

/** Answer a range of a whole track from its pieces: from the asked byte to the end of that piece. */
async function chunkedRange(request) {
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("Range")) ?? [];
  if (from === undefined) return fetch(request);
  const start = Number(from);
  const index = Math.floor(start / CHUNK_BYTES);
  const chunk = await getChunk(request.url, index);
  // Too large to keep, a sign-in page, an error: the browser gets the server's own answer
  if (!chunk) return fetch(request);

  const offset = start - index * CHUNK_BYTES;
  const body = chunk.blob.slice(offset, to ? offset + Number(to) - start + 1 : undefined);
  return new Response(body, {
    status: 206,
    headers: {
      // Tells the page's download that this worker keeps what it fetches (src/lib/track-download.ts)
      "x-rig-piece": "1",
      "accept-ranges": "bytes",
      "content-type": chunk.type,
      "content-length": String(body.size),
      "content-range": `bytes ${start}-${start + body.size - 1}/${chunk.total}`,
    },
  });
}

/** One request per piece, however many are waiting for it. */
const pending = new Map();

function getChunk(url, index) {
  const key = `${url}&chunk=${index}`;
  if (!pending.has(key)) pending.set(key, loadChunk(url, index, key).finally(() => pending.delete(key)));
  return pending.get(key);
}

/** From the cache, else the network; null if this file is not one to keep. */
async function loadChunk(url, index, key) {
  const cache = await caches.open(CHUNK_CACHE);
  const stored = await cache.match(key);
  // Every piece must be of the same version of the file as the first
  const first = index === 0 ? undefined : await cache.match(`${url}&chunk=0`);
  const headers = { Range: `bytes=${index * CHUNK_BYTES}-${(index + 1) * CHUNK_BYTES - 1}` };
  // Tags are edited in place, so the start of a track checks that the file is still the one kept
  const modified = index === 0 && stored?.headers.get("last-modified");
  if (modified) headers["If-Modified-Since"] = modified;
  else if (stored && first && sameFile(stored, first)) return keptChunk(cache, url, stored);

  let response;
  try {
    response = await fetchRetrying(url, headers);
  } catch (err) {
    if (modified) return keptChunk(cache, url, stored);
    throw err;
  }
  if (response.status === 304) return keptChunk(cache, url, stored);
  const total = response.headers.get("content-range")?.split("/")[1];
  if (response.status !== 206 || !isAudioResponse(response) || !(Number(total) <= MAX_CHUNKED_BYTES)) {
    await response.body?.cancel();
    return null;
  }
  const chunk = new Response(await response.blob(), {
    headers: {
      "content-type": response.headers.get("content-type"),
      "last-modified": response.headers.get("last-modified") ?? "",
      "x-total": total,
    },
  });
  try {
    if (first && !sameFile(chunk, first)) {
      // Changed since the track started: keep none of it. The piece is still answered from here, as
      // the player fails if a stream passes from the worker's own answers to the network's
      await forgetTrack(cache, url);
      return readChunk(chunk);
    }
    if (index === 0) await forgetTrack(cache, url);
    await touchTrack(cache, url);
    // Without the first piece there is nothing to check a later one against
    if (index === 0 || first) await cache.put(key, chunk.clone());
  } catch (err) {
    // Playback must not fail because the cache is full
    console.warn("audio chunk not cached", err);
  }
  return readChunk(chunk);
}

const sameFile = (a, b) => ["last-modified", "x-total"].every((h) => a.headers.get(h) === b.headers.get(h));

async function keptChunk(cache, url, stored) {
  try {
    await touchTrack(cache, url);
  } catch (err) {
    console.warn("audio cache order not saved", err);
  }
  return readChunk(stored);
}

async function readChunk(response) {
  return {
    blob: await response.blob(),
    type: response.headers.get("content-type"),
    total: Number(response.headers.get("x-total")),
  };
}

/** The browser does not retry what a service worker failed to get, so this does. */
async function fetchRetrying(url, headers) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, { headers, cache: "no-store" });
    } catch (err) {
      if (attempt === CHUNK_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS * attempt));
    }
  }
}

const trackOf = (request) => request.url.slice(0, request.url.lastIndexOf("&chunk="));

async function forgetTrack(cache, url) {
  const keys = await cache.keys();
  await Promise.all(keys.filter((k) => trackOf(k) === url).map((k) => cache.delete(k)));
}

let touching = Promise.resolve();

/**
 * Note that a track was just used, and drop every piece that is not of one of the last few used. One
 * at a time: the order is read, changed and written back.
 */
function touchTrack(cache, url) {
  const run = touching.then(async () => {
    const order = new URL("/reverb-track-order", url).href;
    const before = (await (await cache.match(order))?.json()) ?? [];
    if (before.at(-1) === url) return;
    const kept = [...before.filter((track) => track !== url), url].slice(-MAX_CHUNKED_TRACKS);
    await cache.put(order, Response.json(kept));
    const keys = await cache.keys();
    const old = keys.filter((k) => k.url !== order && !kept.includes(trackOf(k)));
    await Promise.all(old.map((k) => cache.delete(k)));
  });
  touching = run.catch(() => {});
  return run;
}

/** Cache-first for whole-file audio fetches (clips and loudness measurement). */
async function audioCacheFirst(request) {
  const cache = await caches.open(AUDIO_CACHE);

  const cacheKey = new Request(request.url, { method: "GET", headers: {} });
  const cached = await cache.match(cacheKey);

  if (cached && Date.now() - Number(cached.headers.get(CACHED_AT)) <= MAX_AUDIO_AGE_MS) {
    return cached;
  }

  // Not cached — fetch from network.
  try {
    const response = await fetch(request);
    // Only full responses: Cache.put rejects 206.
    if (response.status === 200 && isAudioResponse(response)) {
      await storeAudio(cache, cacheKey, response.clone());
    }
    return response;
  } catch {
    return new Response("Offline", { status: 503 });
  }
}

/** Store a timestamped copy, then drop the oldest entries beyond the limit. */
async function storeAudio(cache, key, response) {
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT, String(Date.now()));
  try {
    // Delete first so a refreshed entry moves to the back of keys()
    await cache.delete(key);
    await cache.put(key, new Response(await response.arrayBuffer(), { headers }));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, -MAX_AUDIO_ENTRIES).map((k) => cache.delete(k)));
  } catch (err) {
    // Playback must not fail because the cache is full
    console.warn("audio cache write failed", err);
  }
}

/**
 * Network-first for metadata — falls back to cache when offline.
 */
async function networkFirstMeta(request) {
  const cache = await caches.open(META_CACHE);

  try {
    const response = await fetch(request);
    if (response.ok) {
      await storeMeta(cache, request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: "Offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

/** Only real answers: a Subsonic error or a login page must not replace a good entry. */
async function storeMeta(cache, request, response) {
  try {
    const data = await response.clone().json();
    if (data?.["subsonic-response"]?.status !== "ok") return;
    await cache.put(request, response);
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, -MAX_META_ENTRIES).map((k) => cache.delete(k)));
  } catch (err) {
    console.warn("metadata not cached", err);
  }
}

function isAudioResponse(response) {
  const ct = response.headers.get("Content-Type") || "";
  return ct.includes("audio") || ct.includes("octet-stream");
}

