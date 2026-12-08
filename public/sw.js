const AUDIO_CACHE = "reverb-audio-v2"; // must match src/lib/normalize.ts
const META_CACHE = "reverb-meta-v1";

// Bounds on the audio cache: size on the device, and how long a replaced file can linger.
const MAX_AUDIO_ENTRIES = 100;
const MAX_AUDIO_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CACHED_AT = "x-cached-at";

// Endpoints that serve binary audio data — cache-first strategy.
const AUDIO_PATHS = ["/api/reverb/stream"];

// Metadata endpoints — network-first with cache fallback.
const META_PATHS = [
  "/api/reverb/getAlbum",
  "/api/reverb/getRandomSongs",
  "/api/reverb/getStarred2",
  "/api/reverb/search3",
  "/api/reverb/getLyricsBySongId",
];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== AUDIO_CACHE && k !== META_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const path = url.pathname;

  if (AUDIO_PATHS.some((p) => path.startsWith(p))) {
    e.respondWith(audioCacheFirst(e.request));
    return;
  }

  if (META_PATHS.some((p) => path.startsWith(p))) {
    e.respondWith(networkFirstMeta(e.request));
    return;
  }

  // All other requests — pass through.
});

/**
 * Cache-first for audio streams.
 * Handles Range requests from cache by slicing the cached ArrayBuffer.
 */
async function audioCacheFirst(request) {
  const cache = await caches.open(AUDIO_CACHE);

  // Use a cache key without Range header (store full response).
  const cacheKey = new Request(request.url, { method: "GET", headers: {} });
  const cached = await cache.match(cacheKey);

  if (cached && Date.now() - Number(cached.headers.get(CACHED_AT)) <= MAX_AUDIO_AGE_MS) {
    const rangeHeader = request.headers.get("Range");
    if (rangeHeader) {
      return serveRangeFromCache(cached, rangeHeader);
    }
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
 * Serve a Range request from a cached full response.
 */
async function serveRangeFromCache(cached, rangeHeader) {
  const buffer = await cached.arrayBuffer();
  const total = buffer.byteLength;
  const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);

  if (!match) {
    return new Response(buffer, {
      status: 200,
      headers: cached.headers,
    });
  }

  const start = parseInt(match[1], 10);
  const end = match[2] ? parseInt(match[2], 10) : total - 1;
  const clampedEnd = Math.min(end, total - 1);

  if (start > clampedEnd || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${total}` },
    });
  }

  const slice = buffer.slice(start, clampedEnd + 1);
  return new Response(slice, {
    status: 206,
    headers: {
      "Content-Type": cached.headers.get("Content-Type") || "audio/mpeg",
      "Content-Length": String(slice.byteLength),
      "Content-Range": `bytes ${start}-${clampedEnd}/${total}`,
      "Accept-Ranges": "bytes",
    },
  });
}

/**
 * Network-first for metadata — falls back to cache when offline.
 */
async function networkFirstMeta(request) {
  const cache = await caches.open(META_CACHE);

  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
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

function isAudioResponse(response) {
  const ct = response.headers.get("Content-Type") || "";
  return ct.includes("audio") || ct.includes("octet-stream");
}

