import { buildArtistSearchUrl, fetchMusicBrainz, MusicBrainzError } from "@/lib/musicbrainz";

export interface ArtistCandidate {
  mbid: string;
  name: string;
  /** MusicBrainz's note telling same-named artists apart ("Japanese singer"). */
  disambiguation: string;
  type: string;
  country: string;
  /** Year the artist began, if known. */
  begin: string;
}

interface RawArtist {
  id: string;
  name: string;
  disambiguation?: string;
  type?: string;
  country?: string;
  "life-span"?: { begin?: string };
}

const LIMIT = 6;
/** The search pool is shared with other clients, so MusicBrainz sometimes answers "busy"; ask again shortly. */
const BUSY = new Set([429, 503, 504]);
const ATTEMPTS = 3;
const RETRY_MS = 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPatiently(url: string): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchMusicBrainz(url);
    } catch (e) {
      if (!(e instanceof MusicBrainzError) || !BUSY.has(e.status) || attempt >= ATTEMPTS) throw e;
      await sleep(RETRY_MS * attempt);
    }
  }
}

/** Possible MusicBrainz matches for an artist name, best first. Retries briefly while MusicBrainz is busy. */
export async function searchArtists(name: string): Promise<ArtistCandidate[]> {
  const body = (await fetchPatiently(buildArtistSearchUrl(name, LIMIT))) as { artists?: RawArtist[] };
  return (body.artists ?? []).map((a) => ({
    mbid: a.id,
    name: a.name,
    disambiguation: a.disambiguation ?? "",
    type: a.type ?? "",
    country: a.country ?? "",
    begin: (a["life-span"]?.begin ?? "").slice(0, 4),
  }));
}
