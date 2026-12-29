import { shuffle } from "@/lib/decade";
import { cleanFilename } from "@/lib/folder-name";
import { loadPlays } from "@/lib/my-plays";
import { readJson } from "@/lib/read-json";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";
import type { Located } from "@/hooks/use-connections";

/** How many of the artists played most to look around. */
const LIKED = 5;
/** How many artists like them to look through for an album. */
const TRIED = 5;

export const similarTo = async (artist: string) =>
  (await readJson<{ similar: Located[] }>(await fetch(`/api/library/about/similar?${new URLSearchParams({ artist })}`))).similar;

/**
 * An album of the library the viewer has never played a song of, by an artist who sounds like those named and is
 * not one of them. Another one each time; null when none is found.
 */
export async function pickTryOut(artists: string[]): Promise<AlbumSummary | null> {
  const liked = artists.slice(0, LIKED).map(cleanFilename).filter(Boolean);
  const [plays, ...similar] = await Promise.all([loadPlays(), ...liked.map(similarTo)]);
  const known = new Set(artists.map(cleanFilename));
  const folders = new Set(similar.flat().flatMap(({ folder }) => (folder && !known.has(folder) ? [folder] : [])));
  for (const folder of shuffle([...folders]).slice(0, TRIED)) {
    for (const album of shuffle((await reverbApi.findArtist(folder))?.album ?? [])) {
      const { song } = await reverbApi.getAlbum(album.id);
      if (!song.some(({ id }) => plays.get(id))) return album;
    }
  }
  return null;
}
