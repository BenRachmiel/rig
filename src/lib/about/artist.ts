import { albumId, article, artistId, releaseGroupRelations, same, type Found } from "./lookup";
import { mbidOf } from "@/lib/discover/crawl";
import { artistRelations } from "@/lib/discover/relations";
import { getState, persist } from "@/lib/discover/service";

interface Options {
  /** There was an answer before, so MusicBrainz is asked for the links again. */
  renewal?: boolean;
  pauseMs?: number;
}

/**
 * Who the artist is and where they are linked to are shared with Discover, so a match made here
 * serves recommendations and photos too, and theirs serve this page.
 */
export async function findArtist(artist: string, albums: string[], { renewal = false, pauseMs }: Options = {}): Promise<Found | null> {
  const state = await getState();
  let id = mbidOf(state, artist);
  if (!id) {
    id = await artistId(artist, albums, pauseMs);
    // A miss is not recorded: Discover looks artists up another way, which may still find them
    if (!id) return null;
    state.artists[artist] = { mbid: id, at: Date.now() };
    await persist();
  }
  const relations = await artistRelations(state, id, { pauseMs, ...(renewal && { maxAge: 0 }) });
  if (!relations) return null;
  await persist();
  return { entity: "artist", mbid: id, article: await article(relations) };
}

export async function findAlbum(artist: string, album: string, { pauseMs }: Options = {}): Promise<Found | null> {
  const state = await getState();
  // Discover has already listed an artist's most played, which saves a search
  const artistMbid = mbidOf(state, artist);
  const listed = artistMbid ? state.albums[artistMbid]?.items.find((a) => same(a.name, album))?.mbid : undefined;
  const id = listed ?? (await albumId(artist, album, pauseMs));
  if (!id) return null;
  const relations = await releaseGroupRelations(id, pauseMs);
  state.links[id] = { at: Date.now(), relations };
  await persist();
  return { entity: "release-group", mbid: id, article: await article(relations) };
}
