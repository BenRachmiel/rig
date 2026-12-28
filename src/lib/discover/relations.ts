import { buildArtistLinksUrl, fetchMusicBrainzInTurn, MusicBrainzError } from "@/lib/musicbrainz";
import { REFRESH_MS } from "./crawl";
import type { Relation, State } from "./store";

/**
 * An artist's links, from `state` while it holds them, else from MusicBrainz and into `state`, which
 * the caller saves. Null if MusicBrainz has no such artist.
 */
export async function artistRelations(
  state: State,
  mbid: string,
  { maxAge = REFRESH_MS, now = Date.now(), pauseMs = undefined as number | undefined } = {},
): Promise<Relation[] | null> {
  const known = state.links[mbid];
  if (known && now - known.at < maxAge) return known.relations;
  try {
    const body = (await fetchMusicBrainzInTurn(buildArtistLinksUrl(mbid), pauseMs)) as { relations?: Relation[] };
    const relations = (body.relations ?? []).filter((r) => r.url).map(({ type, url }) => ({ type, url: { resource: url!.resource } }));
    state.links[mbid] = { at: now, relations };
    return relations;
  } catch (e) {
    if (e instanceof MusicBrainzError && e.status === 404) return null;
    throw e;
  }
}
