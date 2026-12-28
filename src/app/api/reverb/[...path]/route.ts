import { PREAMP_ADMIN_URL } from "@/lib/env";
import { preampHeaders } from "@/lib/identity";
import { fetchUpstream, readLimited } from "@/lib/upstream";

const COVER_MAX_AGE_S = 3600;

/** What the UI calls. The rest of the Subsonic API stays closed to it. */
const ENDPOINTS = new Set([
  "ping", "getArtists", "getArtist", "getRandomSongs", "getAlbum", "getAlbumList2", "search3", "getLyricsBySongId",
  "stream", "getCoverArt", "scrobble", "star", "unstar", "setRating",
]);

async function proxy(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = new URL(request.url);

  // Only set f=json for metadata endpoints — stream/getCoverArt return binary
  const endpoint = path[0];
  if (path.length !== 1 || !ENDPOINTS.has(endpoint)) return new Response("Unknown endpoint", { status: 404 });
  const binaryEndpoints = new Set(["stream", "getCoverArt", "download"]);
  if (!binaryEndpoints.has(endpoint)) {
    url.searchParams.set("f", "json");
  }

  // preamp's internal port takes our word for whom this is, so stars and plays are theirs
  const upstreamHeaders = new Headers(preampHeaders(request.headers));
  const ct = request.headers.get("content-type");
  if (ct) upstreamHeaders.set("content-type", ct);

  for (const name of ["range", "if-range", "if-modified-since"]) {
    const val = request.headers.get(name);
    if (val) upstreamHeaders.set(name, val);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await readLimited(request) : undefined;
  if (body === null) return new Response("Request body too large", { status: 413 });

  const upstream = await fetchUpstream(`${PREAMP_ADMIN_URL}/rest/${endpoint}?${url.searchParams}`, {
    method: request.method,
    headers: upstreamHeaders,
    body,
  });

  const headers = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified"]) {
    const val = upstream.headers.get(name);
    if (val) headers.set(name, val);
  }

  // preamp marks covers immutable, but its ids survive a cover change, so cache them briefly
  // Checked by type, not status: its Subsonic errors come back as HTTP 200
  if (endpoint === "getCoverArt" && upstream.headers.get("content-type")?.startsWith("image/")) {
    headers.set("cache-control", `private, max-age=${COVER_MAX_AGE_S}`);
  }

  // Kept by the browser but checked on every use: a 304 lets the waveform reuse the player's download
  if (endpoint === "stream" && headers.has("last-modified")) headers.set("cache-control", "private, no-cache");

  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = proxy;
export const POST = proxy;
