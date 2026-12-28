"use client";

import { Suspense, use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { About } from "@/components/library/about";
import { AlbumPanel } from "@/components/library/album-panel";
import { AlbumShelf } from "@/components/library/album-shelf";
import { ALBUM_GRID } from "@/components/library/album-tile";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { CoverWash } from "@/components/library/cover-wash";
import { Skeleton } from "@/components/ui/skeleton";
import { loadArtist } from "@/lib/artist-albums";
import { reportError } from "@/lib/report-error";

const PHOTO_PX = 384;
/** The open album is in the query, so that Back closes it. */
const OPEN_PARAM = "album";

export default function ArtistPage({ params }: { params: Promise<{ artist: string }> }) {
  const { artist } = use(params);
  const name = decodeURIComponent(artist);
  return (
    <Suspense>
      <Artist key={name} name={name} />
    </Suspense>
  );
}

function Artist({ name }: { name: string }) {
  const [artist, setArtist] = useState<Awaited<ReturnType<typeof loadArtist>> | null>(null);
  const [loading, setLoading] = useState(true);
  const open = useSearchParams().get(OPEN_PARAM);

  useEffect(() => {
    loadArtist(name)
      .then(setArtist)
      .catch(reportError("Could not load albums"))
      .finally(() => setLoading(false));
  }, [name]);

  const albums = artist?.albums ?? [];
  const opened = albums.find((a) => a.name === open);
  const tracks = albums.reduce((sum, a) => sum + (a.indexed?.songCount ?? 0), 0);

  // One history entry however many albums are looked at
  const show = (album: string) => {
    const url = `?${new URLSearchParams({ [OPEN_PARAM]: album })}`;
    if (open === null) window.history.pushState({ albumOpened: true }, "", url);
    // Only what is ours: handed Next's own state back, it takes the call for its own and ignores the new URL
    else window.history.replaceState({ albumOpened: window.history.state?.albumOpened }, "", url);
  };
  const close = () => {
    if (window.history.state?.albumOpened) window.history.back();
    else window.history.replaceState(null, "", window.location.pathname);
  };

  return (
    // The outer box lets the wash span the window, which is wider than the page column
    <div className="relative isolate">
    <CoverWash src={albums[0]?.coverSrc} />
    <div className="page flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <ArtistPhoto coverArt={artist?.photo} px={PHOTO_PX} className="size-20 sm:size-28" />
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight break-words">{name}</h1>
          <p className="font-mono text-xs uppercase text-muted-foreground">
            {albums.length} album{albums.length !== 1 ? "s" : ""}
            {tracks > 0 && ` · ${tracks} track${tracks !== 1 ? "s" : ""}`}
          </p>
        </div>
      </div>

      {loading ? (
        <div className={ALBUM_GRID}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-md" />
          ))}
        </div>
      ) : (
        <AlbumShelf
          title="Albums"
          albums={albums}
          selected={opened?.name}
          onOpen={(album) => (album.name === open ? close() : show(album.name))}
        />
      )}

      {opened && <AlbumPanel key={opened.name} album={opened} onClose={close} />}

      {artist && <About key={artist.folder} artist={artist.folder} />}
    </div>
    </div>
  );
}
