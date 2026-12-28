import { useCallback } from "react";
import { useLoaded } from "@/hooks/use-loaded";
import { loadArtist, loadTracks, type ShelfAlbum } from "@/lib/artist-albums";
import type { Track } from "@/lib/my-plays";

const NONE: Track[] = [];
const NO_ALBUMS: ShelfAlbum[] = [];

/** An artist's albums, as on their shelf; none until they arrive. */
export function useArtistAlbums(artist: string): ShelfAlbum[] {
  const load = useCallback(() => loadArtist(artist), [artist]);
  return useLoaded(load).data?.albums ?? NO_ALBUMS;
}

/** The songs of some albums. `albums` must be the same array from one render to the next. */
export function useTracks(albums: ShelfAlbum[]): Track[] {
  const load = useCallback(() => loadTracks(albums), [albums]);
  return useLoaded(load).data ?? NONE;
}
