import { byName, cleanFilename } from "@/lib/folder-name";
import { ALBUM_PAGE, reverbApi } from "@/lib/reverb-api";
import { shuffle } from "@/lib/shuffle";
import { similarTo } from "@/lib/similar";
import type { AlbumSummary } from "@/types/api";

/** How many of the artists played most to look around. */
const LIKED = 5;
/** How many artists like them to look through for an album. */
const TRIED = 5;

/** The ids of the albums the viewer has ever played a song of. */
async function playedAlbums(): Promise<Set<string>> {
  const played = new Set<string>();
  for (let offset = 0; ; offset += ALBUM_PAGE) {
    const page = await reverbApi.getAlbumList("recent", ALBUM_PAGE, offset);
    page.forEach(({ id }) => played.add(id));
    if (page.length < ALBUM_PAGE) return played;
  }
}

/** The folders of artists like these. Those that cannot be looked up are passed over. */
async function foldersLike(artists: string[]): Promise<string[]> {
  const lists = await Promise.allSettled(artists.map(similarTo));
  return lists.flatMap((list) => {
    if (list.status === "fulfilled") return list.value.flatMap(({ folder }) => folder ?? []);
    console.warn("no similar artists", list.reason);
    return [];
  });
}

/**
 * An album of the library the viewer has never played a song of, by an artist who sounds like those named and is
 * not one of them. Another one each time; null when none is found.
 */
export async function pickTryOut(artists: string[]): Promise<AlbumSummary | null> {
  const named = artists.map(cleanFilename).filter(Boolean);
  const known = new Set(named.map((name) => name.toLowerCase()));
  const folders = new Set((await foldersLike(named.slice(0, LIKED))).filter((folder) => !known.has(folder.toLowerCase())));
  if (!folders.size) return null;
  const [played, everyone] = await Promise.all([playedAlbums(), reverbApi.getArtists()]);
  for (const folder of shuffle([...folders]).slice(0, TRIED)) {
    const artist = byName(everyone, folder);
    if (!artist) continue;
    const unheard = ((await reverbApi.getArtist(artist.id)).album ?? []).filter(({ id }) => !played.has(id));
    if (unheard.length) return shuffle(unheard)[0];
  }
  return null;
}
