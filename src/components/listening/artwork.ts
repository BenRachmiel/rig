"use client";

import { createContext } from "react";
import { reverbApi } from "@/lib/reverb-api";
import { trackPlaces } from "@/lib/track-places";

/**
 * What the dashboard wants beyond its stats: from the library, unless whoever draws it has its own.
 * Each function must stay the same one from one render to the next.
 */
export const Artwork = createContext({
  /** What is listed is in the viewer's own library, to be played. */
  playable: true,
  /** Nothing is no picture. */
  coverUrl: reverbApi.coverArtUrl as (id: string, size: number) => string | undefined,
  artistPhotos: reverbApi.artistPhotos,
  /** Song id -> its place, for songs on these albums. */
  placesOn: async (albumIds: string[]) => {
    // One album gone since it was played must not cost the others theirs
    const found = await Promise.allSettled(albumIds.map((id) => reverbApi.getAlbum(id)));
    return trackPlaces(found.flatMap((a) => (a.status === "fulfilled" ? [a.value] : [])));
  },
});
