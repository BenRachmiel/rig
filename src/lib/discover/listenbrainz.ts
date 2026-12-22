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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET JSON, pausing when the rate limit is nearly spent. An empty body (no match) gives null. */
async function get(url: string, token?: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(token && { Authorization: `Token ${token}` }),
    },
  });
  if (!res.ok) throw new Error(`ListenBrainz returned ${res.status}`);
  const remaining = Number(res.headers.get("X-RateLimit-Remaining") ?? Infinity);
  if (remaining <= RATE_LIMIT_FLOOR) {
    const reset = Number(res.headers.get("X-RateLimit-Reset-In") ?? DEFAULT_RESET_SECONDS);
    await sleep((reset + 1) * 1000);
  }
  const text = await res.text();
  return text.trim() ? JSON.parse(text) : null;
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
