import { albumId, article, artistId, same, type Found } from "./lookup";
import { mbidOf } from "@/lib/discover/crawl";
import type { Relation } from "@/lib/discover/store";
import { relationsOf } from "@/lib/discover/relations";
import { getState, persist } from "@/lib/discover/service";
import { nextTicket, type Turn } from "@/lib/musicbrainz";

/** The match was made but its article could not be read; who was meant is still good to use. */
export class ArticleError extends Error {
  override name = "ArticleError";
  constructor(readonly found: Found, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

async function read(entity: Found["entity"], mbid: string, relations: Relation[]): Promise<Found> {
  const found = await article(relations).catch((e) => {
    throw new ArticleError({ entity, mbid, article: null }, e);
  });
  return { entity, mbid, article: found };
}

interface Options {
  /** There was an answer before, so MusicBrainz is asked for the links again. */
  renewal?: boolean;
  /** Nobody is waiting for it. */
  background?: boolean;
  pauseMs?: number;
}

const turnOf = ({ background, pauseMs }: Options): Turn => ({ pauseMs, order: background ? 0 : nextTicket() });

/**
 * Who the artist is and where they are linked to are shared with Discover, so a match made here
 * serves recommendations and photos too, and theirs serve this page.
 */
export async function findArtist(artist: string, albums: string[], options: Options = {}): Promise<Found | null> {
  const state = await getState();
  const turn = turnOf(options);
  let id = mbidOf(state, artist);
  if (!id) {
    id = await artistId(artist, albums, turn);
    // A miss is not recorded: Discover looks artists up another way, which may still find them
    if (!id) return null;
    state.artists[artist] = { mbid: id, at: Date.now() };
    await persist();
  }
  const relations = await relationsOf(state, "artist", id, { ...turn, ...(options.renewal && { maxAge: 0 }) });
  if (!relations) return null;
  await persist();
  return read("artist", id, relations);
}

export async function findAlbum(artist: string, album: string, options: Options = {}): Promise<Found | null> {
  const state = await getState();
  const turn = turnOf(options);
  const artistMbid = mbidOf(state, artist);
  // Discover has already listed an artist's most played, which saves a search
  const listed = artistMbid ? state.albums[artistMbid]?.items.find((a) => same(a.name, album))?.mbid : undefined;
  const id = listed ?? (await albumId(artist, album, artistMbid, turn));
  if (!id) return null;
  const relations = await relationsOf(state, "release-group", id, { ...turn, ...(options.renewal && { maxAge: 0 }) });
  if (!relations) return null;
  await persist();
  return read("release-group", id, relations);
}
