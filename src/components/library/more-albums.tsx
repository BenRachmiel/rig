"use client";

import { useEffect, useState } from "react";
import { AlbumShelf } from "@/components/library/album-shelf";
import { loadArtist, type ShelfAlbum } from "@/lib/artist-albums";

/** The rest of an artist's albums, under one of them. */
export function MoreAlbums({ artist, except }: { artist: string; except: string }) {
  const [albums, setAlbums] = useState<ShelfAlbum[]>([]);

  useEffect(() => {
    let current = true;
    loadArtist(artist).then(
      (found) => { if (current) setAlbums(found.albums); },
      // An extra: the album above is what the page is for
      (e) => console.warn("could not list the artist's other albums", e),
    );
    return () => { current = false; };
  }, [artist]);

  const others = albums.filter((a) => a.name !== except);
  return others.length > 0 && <AlbumShelf title={`More by ${artist}`} albums={others} />;
}
