import { buildArtistSearchUrl, fetchMusicBrainzInTurn } from "@/lib/musicbrainz";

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
/** Someone is picking a match, so a busy MusicBrainz is not waited out for long. */
const RETRIES = 2;

/** Possible MusicBrainz matches for an artist name, best first. Retries briefly while MusicBrainz is busy. */
export async function searchArtists(name: string): Promise<ArtistCandidate[]> {
  const body = (await fetchMusicBrainzInTurn(buildArtistSearchUrl(name, LIMIT), { retries: RETRIES })) as { artists?: RawArtist[] };
  return (body.artists ?? []).map((a) => ({
    mbid: a.id,
    name: a.name,
    disambiguation: a.disambiguation ?? "",
    type: a.type ?? "",
    country: a.country ?? "",
    begin: (a["life-span"]?.begin ?? "").slice(0, 4),
  }));
}
