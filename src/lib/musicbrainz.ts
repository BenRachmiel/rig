/** Escape Lucene special characters: + - & | ! ( ) { } [ ] ^ " ~ * ? : \ / */
export function escapeLucene(s: string): string {
  return s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, "\\$1");
}

export const MB_BASE = "https://musicbrainz.org/ws/2";
export const USER_AGENT = "rig/1.0 (https://github.com/BenRachmiel/rig)";
const REQUEST_TIMEOUT_MS = 15_000;

export function buildReleaseSearchUrl(artist: string, album: string, limit: number): string {
  // Quoted, or the field applies to the first word only.
  const query = `release:"${escapeLucene(album)}" AND artist:"${escapeLucene(artist)}"`;
  return `${MB_BASE}/release?query=${encodeURIComponent(query)}&fmt=json&limit=${limit}`;
}

/**
 * Artist search by name. The query has no field prefix on purpose: the default search covers names,
 * aliases and sort names, so "Tatsuro Yamashita" finds 山下達郎, which a phrase on `artist:` misses.
 */
export function buildArtistSearchUrl(name: string, limit: number): string {
  return `${MB_BASE}/artist?query=${encodeURIComponent(escapeLucene(name))}&fmt=json&limit=${limit}`;
}

/** An artist with links to other sites, a picture and Wikidata among them. */
export function buildArtistLinksUrl(mbid: string): string {
  return `${MB_BASE}/artist/${mbid}?inc=url-rels&fmt=json`;
}

export class MusicBrainzError extends Error {
  constructor(readonly status: number) {
    super(`MusicBrainz returned ${status}`);
  }
}

/** MusicBrainz allows one request per second. */
export const MB_PAUSE_MS = 1100;
/** It answers this when busy, even to a slow client. */
const BUSY = 503;
export const BUSY_RETRIES = 4;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let turn: Promise<unknown> = Promise.resolve();

/**
 * For background and page lookups: one request at a time across all of them, spaced out, waiting
 * longer after each busy answer.
 */
export function fetchMusicBrainzInTurn(url: string, pauseMs = MB_PAUSE_MS): Promise<unknown> {
  const answer = turn.then(async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetchMusicBrainz(url);
      } catch (e) {
        if (!(e instanceof MusicBrainzError) || e.status !== BUSY || attempt > BUSY_RETRIES) throw e;
        await sleep(pauseMs * 2 ** attempt);
      }
    }
  });
  turn = answer.catch(() => {}).then(() => sleep(pauseMs));
  return answer;
}

export async function fetchMusicBrainz(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new MusicBrainzError(res.status);
  return res.json();
}
