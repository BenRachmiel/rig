import { buildLinksUrl, fetchMusicBrainzInTurn, MusicBrainzError, type Entity, type Turn } from "@/lib/musicbrainz";
import { REFRESH_MS } from "./crawl";
import type { Relation, State } from "./store";

/**
 * The links of an artist or release group, from `state` while it holds them, else from MusicBrainz
 * and into `state`, which the caller saves. Null if MusicBrainz has no such entry.
 */
export async function relationsOf(
  state: State,
  entity: Entity,
  mbid: string,
  { maxAge = REFRESH_MS, now = Date.now(), ...turn }: Turn & { maxAge?: number; now?: number } = {},
): Promise<Relation[] | null> {
  const known = state.links[mbid];
  if (known && now - known.at < maxAge) return known.relations;
  try {
    const body = (await fetchMusicBrainzInTurn(buildLinksUrl(entity, mbid), turn)) as { relations?: Relation[] };
    const relations = (body.relations ?? []).filter((r) => r.url).map(({ type, url }) => ({ type, url: { resource: url!.resource } }));
    state.links[mbid] = { at: now, relations };
    return relations;
  } catch (e) {
    if (e instanceof MusicBrainzError && e.status === 404) return null;
    throw e;
  }
}

/** What follows `prefix` in the link of this type that starts with it. */
export const linkedPage = (relations: Relation[], type: string, prefix: string): string | undefined =>
  relations.find((r) => r.type === type && r.url?.resource.startsWith(prefix))?.url?.resource.slice(prefix.length);
