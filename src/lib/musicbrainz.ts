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

/** The releases of a release group already matched, found as a search so that they come with their tags. */
export function buildReleaseGroupSearchUrl(releaseGroup: string, limit: number): string {
  return `${MB_BASE}/release?query=${encodeURIComponent(`rgid:${releaseGroup} AND status:official`)}&fmt=json&limit=${limit}`;
}

/**
 * Artist search by name. The query has no field prefix on purpose: the default search covers names,
 * aliases and sort names, so "Tatsuro Yamashita" finds 山下達郎, which a phrase on `artist:` misses.
 */
export function buildArtistSearchUrl(name: string, limit: number): string {
  return `${MB_BASE}/artist?query=${encodeURIComponent(escapeLucene(name))}&fmt=json&limit=${limit}`;
}

export type Entity = "artist" | "release-group";

/** An entry with its links to other sites, a picture and Wikidata among them. */
export function buildLinksUrl(entity: Entity, mbid: string): string {
  return `${MB_BASE}/${entity}/${mbid}?inc=url-rels&fmt=json`;
}

export class MusicBrainzError extends Error {
  constructor(readonly status: number) {
    super(`MusicBrainz returned ${status}`);
  }
}

/** MusicBrainz allows one request per second. */
export const MB_PAUSE_MS = 1100;
/** It answers these when busy, even to a slow client. */
const BUSY = new Set([429, 503, 504]);
const RETRIES = 3;
const MAX_WAIT_MS = 20_000;

export interface Turn {
  pauseMs?: number;
  /**
   * Where in line: the highest goes first. Give all the requests of one lookup the same ticket, so
   * that someone waiting now is not behind lookups they have left. 0 is for work nobody waits on.
   */
  order?: number;
  retries?: number;
  signal?: AbortSignal;
}

let tickets = 0;
export const nextTicket = () => ++tickets;

interface Job {
  order: number;
  run: () => Promise<void>;
}

const waiting: Job[] = [];
let working = false;
/** When the last request ended, and how long to leave after it. */
let last = { at: 0, pauseMs: 0 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function work() {
  working = true;
  while (waiting.length) {
    // Never longer than one pause, whatever the clock has done since
    const wait = Math.min(last.pauseMs, last.at + last.pauseMs - Date.now());
    if (wait > 0) await sleep(wait);
    // Chosen after the pause, so that a newer arrival counts. Equals go in the order they came
    const next = waiting.reduce((best, job, i) => (job.order > waiting[best].order ? i : best), 0);
    const [job] = waiting.splice(next, 1);
    await job.run();
  }
  working = false;
}

/** One request at a time across all of rig, spaced out, waiting longer after each busy answer. */
export function fetchMusicBrainzInTurn(url: string, turn: Turn = {}): Promise<unknown> {
  const { pauseMs = MB_PAUSE_MS, order = nextTicket(), retries = RETRIES, signal } = turn;
  return new Promise((resolve, reject) => {
    const run = async () => {
      try {
        for (let attempt = 0; ; attempt++) {
          signal?.throwIfAborted();
          try {
            resolve(await fetchMusicBrainz(url));
            break;
          } catch (e) {
            if (!(e instanceof MusicBrainzError && BUSY.has(e.status)) || attempt >= retries) throw e;
            await sleep(Math.min(pauseMs * 2 ** (attempt + 1), MAX_WAIT_MS));
          }
        }
      } catch (e) {
        reject(e);
      }
      // A request given up on before it was sent costs no pause
      if (!signal?.aborted) last = { at: Date.now(), pauseMs };
    };
    waiting.push({ order, run });
    if (!working) void work();
  });
}

export async function fetchMusicBrainz(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new MusicBrainzError(res.status);
  return res.json();
}
