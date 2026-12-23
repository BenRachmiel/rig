"use client";

import { useEffect, useState } from "react";
import { use } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import { artistFolderFor } from "@/lib/artist-folder";
import { Skeleton } from "@/components/ui/skeleton";
import type { LibraryEntry } from "@/types/api";

export default function ArtistPage({
  params,
}: {
  params: Promise<{ artist: string }>;
}) {
  const { artist } = use(params);
  const artistName = decodeURIComponent(artist);
  const [albums, setAlbums] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  // Links made from tags, such as search results, need not spell the folder the same way
  const [folder, setFolder] = useState(artistName);

  useEffect(() => {
    artistFolderFor(artistName)
      .then(async (found) => {
        const { entries } = await libraryApi.browse(found);
        setFolder(found);
        setAlbums(entries.filter((e) => e.type === "directory"));
      })
      .catch(reportError("Could not load albums"))
      .finally(() => setLoading(false));
  }, [artistName]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-4 md:px-6 md:py-6 flex flex-col gap-6">
      <div className="space-y-1">
        <nav className="flex items-center gap-1 text-sm text-muted-foreground">
          <Link href="/library" className="hover:text-foreground transition-colors">
            Library
          </Link>
          <ChevronRight className="h-3 w-3" />
          <span className="text-foreground">{artistName}</span>
        </nav>
        <p className="text-xs text-muted-foreground">
          {albums.length} album{albums.length !== 1 ? "s" : ""}
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="rounded-lg border bg-card overflow-hidden">
              <Skeleton className="aspect-square w-full rounded-none" />
              <Skeleton className="h-4 mx-3 my-2 w-2/3" />
            </div>
          ))}
        </div>
      ) : (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {albums.map((album) => (
          <Link
            key={album.path}
            href={`/library/${encodeURIComponent(folder)}/${encodeURIComponent(album.name)}`}
            className="group flex flex-col rounded-lg border bg-card hover:bg-accent transition-colors overflow-hidden"
          >
            <div className="aspect-square bg-muted relative">
              <img
                src={libraryApi.coverDirUrl(album.path)}
                alt={album.name}
                className="w-full h-full object-cover"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
            <span className="px-3 py-2 text-sm truncate">{album.name}</span>
          </Link>
        ))}
      </div>
      )}
    </div>
  );
}
