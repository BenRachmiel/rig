import { USER_AGENT } from "@/lib/musicbrainz";
import type { Similar } from "./rank";

const LABS_URL = "https://labs.api.listenbrainz.org";
const API_URL = "https://api.listenbrainz.org/1";
/** Session-based similarity, 50 results per artist. */
const SIMILAR_ALGORITHM =
  "session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30";
/** Wait out the window once the remaining quota is this low. */
const RATE_LIMIT_FLOOR = 1;
const DEFAULT_RESET_SECONDS = 10;
/** Per attempt, reading the body included. A big artist's release groups run past 1 MB. */
const REQUEST_TIMEOUT_MS = 30_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Thrown when ListenBrainz still throttles (HTTP 429, or a browser check instead of data) after any retries. */
export class RateLimited extends Error {
  constructor() {
    super("ListenBrainz is rate limiting requests; try again in a minute");
  }
}

export class ListenBrainzError extends Error {
  constructor(readonly status: number) {
    super(`ListenBrainz returned ${status}`);
  }
}

/** How long to wait for the rate-limit window to reset, with a second to spare. */
const resetMs = (res: Response) =>
  (Number(res.headers.get("X-RateLimit-Reset-In") ?? DEFAULT_RESET_SECONDS) + 1) * 1000;

/** Waits before retrying a throttled request, per attempt: 30s, 60s, 90s. */
const THROTTLE_BACKOFF_MS = 30_000;
const DEFAULT_RETRIES = 3;

/**
 * GET JSON, pausing when the rate limit is nearly spent. An empty body (no match) gives null. A 429
 * or a non-JSON reply means throttling: wait and try again up to `retries` times, then throw
 * RateLimited.
 */
async function get(url: string, token?: string, retries = DEFAULT_RETRIES): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        ...(token && { Authorization: `Token ${token}` }),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 429) {
      if (attempt >= retries) throw new RateLimited();
      await sleep(resetMs(res));
      continue;
    }
    if (!res.ok) throw new ListenBrainzError(res.status);
    const remaining = Number(res.headers.get("X-RateLimit-Remaining") ?? Infinity);
    if (remaining <= RATE_LIMIT_FLOOR) await sleep(resetMs(res));
    const text = await res.text();
    if (!text.trim()) return null;
    if (res.headers.get("Content-Type")?.includes("json")) return JSON.parse(text);
    if (attempt >= retries) throw new RateLimited();
    await sleep(THROTTLE_BACKOFF_MS * (attempt + 1));
  }
}

export async function similarArtists(mbid: string): Promise<Similar[]> {
  const q = new URLSearchParams({ artist_mbids: mbid, algorithm: SIMILAR_ALGORITHM });
  return ((await get(`${LABS_URL}/similar-artists/json?${q}`)) as Similar[] | null) ?? [];
}

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}&+,]+/gu, " ").trim();
const COLLABORATOR = /^(?:[&+,]|feat\b|ft\b|featuring\b|with\b|and\b|vs\b|x\b)/;

/**
 * Whether a credit names this artist. Ignores case and punctuation ("Songs: Ohia") and allows
 * collaborators ("Post Malone feat. HARDY"), but not a longer name ("Can" vs "Candlebox").
 */
export function sameArtist(credit: string, name: string): boolean {
  const c = clean(credit);
  const n = clean(name);
  if (!n) return false;
  return c === n || (c.startsWith(n) && COLLABORATOR.test(c.slice(n.length).trim()));
}

export interface ArtistMatch {
  mbid: string;
  credit: string;
}

/** Resolve an artist's MBID through one of their recordings. Needs a user token; null when unmatched. */
export async function lookupArtist(
  token: string,
  artist: string,
  recording: string,
): Promise<ArtistMatch | null> {
  const q = new URLSearchParams({ artist_name: artist, recording_name: recording });
  const body = (await get(`${API_URL}/metadata/lookup/?${q}`, token)) as {
    artist_credit_name?: string;
    artist_mbids?: string[];
  } | null;
  const mbid = body?.artist_mbids?.[0];
  const credit = body?.artist_credit_name ?? "";
  return mbid && sameArtist(credit, artist) ? { mbid, credit } : null;
}

export interface TopAlbum {
  /** MusicBrainz release-group ID. */
  mbid: string;
  name: string;
  year: string;
  listens: number;
}

interface RawReleaseGroup {
  release_group_mbid: string;
  total_listen_count: number;
  release_group: { name: string; type?: string; date?: string };
}

/**
 * An artist's most-listened albums, most first. Singles, EPs and the like are dropped. The
 * response carries every release group with a lot of metadata (over 1 MB for a big artist), so
 * only these few fields are kept. Someone is waiting on this, so a throttled request fails at
 * once with RateLimited instead of retrying.
 */
export async function topAlbums(token: string, artistMbid: string, limit = 5): Promise<TopAlbum[]> {
  const body = (await get(`${API_URL}/popularity/top-release-groups-for-artist/${artistMbid}`, token, 0)) as
    | RawReleaseGroup[]
    | null;
  return (body ?? [])
    .filter((e) => e.release_group.type === "Album")
    .sort((a, b) => b.total_listen_count - a.total_listen_count)
    .slice(0, limit)
    .map((e) => ({
      mbid: e.release_group_mbid,
      name: e.release_group.name,
      year: (e.release_group.date ?? "").slice(0, 4),
      listens: e.total_listen_count,
    }));
}
