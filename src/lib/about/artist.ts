import { artistId, describe, same, type About } from "./lookup";
import { mbidOf } from "@/lib/discover/crawl";
import { artistRelations } from "@/lib/discover/relations";
import { getState, persist } from "@/lib/discover/service";

/** The id of an album Discover has already listed among its artist's most played. */
export async function knownAlbum(artist: string, album: string): Promise<string | undefined> {
  const state = await getState();
  const id = mbidOf(state, artist);
  return id ? state.albums[id]?.items.find((a) => same(a.name, album))?.mbid : undefined;
}

/**
 * Who the artist is and where they are linked to are Discover's to hold, so a match made here
 * serves recommendations and photos too, and theirs serve this page. `renewal` asks MusicBrainz for
 * the links again.
 */
export async function aboutArtist(
  artist: string,
  albums: string[],
  { renewal = false, pauseMs = undefined as number | undefined } = {},
): Promise<About | null> {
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
  return describe("artist", id, relations);
}
