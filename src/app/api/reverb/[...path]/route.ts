import { PREAMP_ADMIN_URL, PREAMP_URL } from "@/lib/env";
import { userOf } from "@/lib/identity";
import { readLimited } from "@/lib/upstream";

const COVER_MAX_AGE_S = 3600;

/** What the UI calls. Its key could otherwise reach the whole Subsonic API. */
const ENDPOINTS = new Set([
  "ping", "getArtists", "getArtist", "getRandomSongs", "getAlbum", "getAlbumList2", "search3", "getLyricsBySongId",
  "stream", "getCoverArt", "scrobble", "star", "unstar", "setRating",
]);

// One key per signed-in user, so that plays and stars are their own. The promise is
// cached, not the key, so concurrent first requests share one mint. A second mint
// would delete the first one's credential.
const apiKeys = new Map<string, Promise<string>>();

async function cleanupStaleCredentials(user: string): Promise<void> {
  const res = await fetch(`${PREAMP_ADMIN_URL}/admin/credentials`, {
    headers: { "remote-user": user },
  });
  if (!res.ok) return;

  const creds = (await res.json()) as { id: string; client_name: string }[];
  await Promise.allSettled(
    creds
      .filter((c) => c.client_name === "rig-reverb")
      .map((c) =>
        fetch(`${PREAMP_ADMIN_URL}/admin/credentials/${c.id}`, {
          method: "DELETE",
          headers: { "remote-user": user },
        }),
      ),
  );
}

async function mintApiKey(user: string): Promise<string> {
  try {
    await cleanupStaleCredentials(user);
  } catch {
    // Best-effort cleanup — proceed to mint regardless.
  }

  const res = await fetch(`${PREAMP_ADMIN_URL}/admin/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "remote-user": user,
    },
    body: JSON.stringify({
      client_name: "rig-reverb",
      legacy_auth: false,
      ttl: "8760h",
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to mint Reverb credential: ${res.status} ${await res.text()}`);
  }

  const cred = (await res.json()) as { secret: string };
  return cred.secret;
}

function apiKey(user: string): Promise<string> {
  let key = apiKeys.get(user);
  if (!key) {
    key = mintApiKey(user).catch((e) => {
      apiKeys.delete(user);
      throw e;
    });
    apiKeys.set(user, key);
  }
  return key;
}

/** preamp reports a bad key as HTTP 200 with a Subsonic error body, in JSON or XML. */
async function isKeyRejected(res: Response): Promise<boolean> {
  if (!/json|xml/.test(res.headers.get("content-type") ?? "")) return false;
  return (await res.clone().text()).includes("wrong username or password");
}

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

  const upstreamHeaders = new Headers();
  const ct = request.headers.get("content-type");
  if (ct) upstreamHeaders.set("content-type", ct);

  const range = request.headers.get("range");
  if (range) upstreamHeaders.set("range", range);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await readLimited(request) : undefined;
  if (body === null) return new Response("Request body too large", { status: 413 });

  const send = (key: string) => {
    url.searchParams.set("apiKey", key);
    const target = `${PREAMP_URL}/rest/${endpoint}?${url.searchParams.toString()}`;
    return fetch(target, { method: request.method, headers: upstreamHeaders, body });
  };

  let upstream: Response;
  try {
    const user = userOf(request.headers);
    const used = apiKey(user);
    upstream = await send(await used);
    if (await isKeyRejected(upstream)) {
      // Another request may already have replaced it
      if (apiKeys.get(user) === used) apiKeys.delete(user);
      upstream = await send(await apiKey(user));
    }
  } catch (e) {
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Reverb proxy failed" }),
      { status: 502, headers: { "content-type": "application/json" } },
    );
  }

  const headers = new Headers();
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const val = upstream.headers.get(name);
    if (val) headers.set(name, val);
  }

  // preamp marks covers immutable, but its ids survive a cover change, so cache them briefly
  // Checked by type, not status: its Subsonic errors come back as HTTP 200
  if (endpoint === "getCoverArt" && upstream.headers.get("content-type")?.startsWith("image/")) {
    headers.set("cache-control", `private, max-age=${COVER_MAX_AGE_S}`);
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}

export const GET = proxy;
export const POST = proxy;
