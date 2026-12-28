"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import Link from "next/link";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import { artistFolderFor } from "@/lib/artist-folder";
import { cleanFilename } from "@/lib/folder-name";
import { reverbApi } from "@/lib/reverb-api";
import { ALBUM_GRID } from "@/components/library/album-tile";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { FadeImage } from "@/components/ui/fade-image";
import { Skeleton } from "@/components/ui/skeleton";
import type { AlbumSummary, LibraryEntry } from "@/types/api";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";

const COVER_PX = 384;
const PHOTO_PX = 384;

/** Album folder name -> preamp's cover id, which it can serve resized. */
function coverIds(albums: AlbumSummary[]): Map<string, string> {
  return new Map(albums.filter((a) => a.coverArt).map((a) => [cleanFilename(a.name), a.coverArt]));
}

export default function ArtistPage({
  params,
}: {
  params: Promise<{ artist: string }>;
}) {
  const { artist } = use(params);
  const artistName = decodeURIComponent(artist);
  const [albums, setAlbums] = useState<LibraryEntry[]>([]);
  const [covers, setCovers] = useState<Map<string, string>>(new Map());
  const [photo, setPhoto] = useState<string>();
  const [loading, setLoading] = useState(true);
  // Links made from tags, such as search results, need not spell the folder the same way
  const [folder, setFolder] = useState(artistName);

  useEffect(() => {
    artistFolderFor(artistName)
      .then(async (found) => {
        const [{ entries }, indexed] = await Promise.all([
          libraryApi.browse(found),
          // Not worth failing the page for: the full-size covers in the folders still work
          reverbApi.findArtist(artistName).catch((e) => {
            console.warn("no artist photo or resized covers", e);
            return null;
          }),
        ]);
        setCovers(coverIds(indexed?.album ?? []));
        setPhoto(indexed?.coverArt);
        setFolder(found);
        setAlbums(entries.filter((e) => e.type === "directory"));
      })
      .catch(reportError("Could not load albums"))
      .finally(() => setLoading(false));
  }, [artistName]);

  return (
    <div className="page flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <ArtistPhoto coverArt={photo} px={PHOTO_PX} className="size-20 sm:size-28" />
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight break-words">{artistName}</h1>
          <p className="font-mono text-xs uppercase text-muted-foreground">
            {albums.length} album{albums.length !== 1 ? "s" : ""}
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
      <div className={ALBUM_GRID}>
        {albums.map((album) => {
          const cover = covers.get(album.name);
          return (
          <Link
            key={album.path}
            href={`/library/${encodeURIComponent(folder)}/${encodeURIComponent(album.name)}`}
            className="group flex flex-col gap-1.5 min-w-0"
          >
            <div className="aspect-square bg-muted relative overflow-hidden rounded-md border">
              <CoverPlaceholder />
              <FadeImage
                src={cover ? reverbApi.coverArtUrl(cover, COVER_PX) : libraryApi.coverDirUrl(album.path)}
                alt={album.name}
                loading="lazy"
              />
            </div>
            <span className="text-sm truncate group-hover:underline">{album.name}</span>
          </Link>
          );
        })}
      </div>
      )}
    </div>
  );
}
