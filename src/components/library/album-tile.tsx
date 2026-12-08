"use client";

import Link from "next/link";
import { Disc3 } from "lucide-react";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";

export const ALBUM_GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-3 gap-y-5";

export function AlbumTile({ album }: { album: AlbumSummary }) {
  return (
    <Link href={`/library-album/${encodeURIComponent(album.id)}`} className="group flex flex-col gap-1.5 min-w-0">
      <div className="relative aspect-square rounded-lg overflow-hidden border bg-muted transition-opacity group-hover:opacity-80 group-active:opacity-60">
        <Disc3 className="absolute inset-0 m-auto size-8 text-muted-foreground/50" />
        {album.coverArt && (
          <img
            src={reverbApi.coverArtUrl(album.coverArt, 384)}
            alt=""
            loading="lazy"
            className="relative size-full object-cover"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        )}
      </div>
      <div className="min-w-0">
        <p className="text-sm truncate" title={album.name}>{album.name}</p>
        <p className="text-xs text-muted-foreground truncate">{album.artist}</p>
      </div>
    </Link>
  );
}
