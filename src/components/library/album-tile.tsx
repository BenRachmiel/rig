"use client";

import { memo } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { albumIdHref } from "@/lib/album-path";
import { SongContextMenu, songsIn } from "@/components/library/song-menu";
import { FadeImage } from "@/components/ui/fade-image";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary } from "@/types/api";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";

export const ALBUM_GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-3 gap-y-5";

/** Memoized: a page of them can hold thousands, each with its menu. */
export const AlbumTile = memo(function AlbumTile({ album }: { album: AlbumSummary }) {
  return (
    <SongContextMenu album songs={songsIn(album.id)} title={album.name}>
      <Link href={albumIdHref(album.id)} className="group flex flex-col gap-1.5 min-w-0">
        <motion.div
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: "spring", stiffness: 400, damping: 28 }}
          className="relative aspect-square rounded-lg overflow-hidden border bg-muted group-hover:shadow-[0_12px_32px_-12px_oklch(var(--rv-fg-oklch)/0.15)]"
        >
          <CoverPlaceholder />
          {album.coverArt && (
            <FadeImage src={reverbApi.coverArtUrl(album.coverArt, 384)} loading="lazy" />
          )}
        </motion.div>
        <div className="min-w-0">
          <p className="text-sm truncate" title={album.name}>{album.name}</p>
          <p className="text-xs text-muted-foreground truncate">{album.artist}</p>
        </div>
      </Link>
    </SongContextMenu>
  );
});
