"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AlbumPlayButton } from "@/components/library/album-play-button";
import { SongContextMenu } from "@/components/library/song-menu";
import { Button } from "@/components/ui/button";
import { ALBUM_GRID } from "@/components/library/album-tile";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";
import { FadeImage } from "@/components/ui/fade-image";
import type { Release } from "@/lib/about/connections";
import type { ShelfAlbum } from "@/lib/artist-albums";
import { musicBrainzReleaseGroupUrl } from "@/lib/links";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";

/** Share of the visible row that an arrow moves by. */
const PAGE_SHARE = 0.8;
const ARROW = "absolute top-[35%] z-10 rounded-full shadow-lg pointer-coarse:hidden";

interface AlbumShelfProps {
  title: string;
  albums: ShelfAlbum[];
  selected?: string;
  /** Your plays, by album folder. */
  plays?: Map<string, number>;
  /** Releases the library does not have, shown after those it does. */
  missing?: Release[];
  /** Opens an album in place. Without it, a cover leads to the album page. */
  onOpen?: (album: ShelfAlbum) => void;
}

/** Albums in a row that scrolls sideways, or all of them in a grid. */
export function AlbumShelf({ title, albums, selected, plays, missing = [], onOpen }: AlbumShelfProps) {
  const [grid, setGrid] = useState(false);
  const [more, setMore] = useState({ left: false, right: false });
  const row = useRef<HTMLUListElement>(null);

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, albums, missing.length, grid]);

  const move = (direction: 1 | -1) =>
    row.current?.scrollBy({ left: direction * row.current.clientWidth * PAGE_SHARE, behavior: "smooth" });
  const overflowing = grid || more.left || more.right;

  return (
    <section className="flex flex-col gap-3 min-w-0" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {overflowing && (
          <Button variant="outline" size="sm" className="rounded-full pointer-coarse:min-h-11" onClick={() => setGrid(!grid)}>
            {grid ? "Show less" : `Show all ${albums.length + missing.length}`}
          </Button>
        )}
      </div>
      <div className="relative">
        <ul
          ref={row}
          onScroll={measure}
          className={cn(grid ? ALBUM_GRID : "flex gap-3 overflow-x-auto scrollbar-none")}
        >
          {albums.map((album) => (
            <AlbumShelfTile
              key={album.name}
              album={album}
              selected={album.name === selected}
              plays={plays?.get(album.name)}
              onOpen={onOpen}
              className={grid ? "" : "w-32 sm:w-40 shrink-0"}
            />
          ))}
          {missing.map((release) => (
            <li key={release.mbid} className={cn("min-w-0", !grid && "w-32 sm:w-40 shrink-0")}>
              <a href={musicBrainzReleaseGroupUrl(release.mbid)} target="_blank" rel="noreferrer" className="group flex flex-col gap-1.5 text-muted-foreground">
                <div className="flex aspect-square items-center justify-center rounded-md border border-dashed p-3 text-center text-xs">
                  Not in your library
                </div>
                <div className="min-w-0">
                  <p className="text-sm truncate group-hover:underline" title={release.title}>{release.title}</p>
                  <p className="text-xs">{release.year}</p>
                </div>
              </a>
            </li>
          ))}
        </ul>
        {!grid && more.left && (
          <Button variant="secondary" size="icon" className={cn(ARROW, "left-1")} onClick={() => move(-1)} aria-label="Scroll back">
            <ChevronLeft />
          </Button>
        )}
        {!grid && more.right && (
          <>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-12 sm:w-24 bg-gradient-to-l from-background to-transparent" />
            <Button variant="secondary" size="icon" className={cn(ARROW, "right-1")} onClick={() => move(1)} aria-label="Scroll on">
              <ChevronRight />
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function AlbumShelfTile({ album, selected, plays, onOpen, className }: {
  album: ShelfAlbum;
  selected: boolean;
  plays?: number;
  onOpen?: (album: ShelfAlbum) => void;
  className: string;
}) {
  const { indexed } = album;

  const open = (e: React.MouseEvent) => {
    // A modified click still opens the album page in another tab
    if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onOpen(album);
  };

  const tile = (
    <li className={cn("relative min-w-0", className)}>
      <Link href={album.href} onClick={open} aria-current={selected} className="group flex flex-col gap-1.5">
        <div className={cn("relative aspect-square overflow-hidden rounded-md border bg-muted", selected && "ring-2 ring-foreground ring-inset border-foreground")}>
          <CoverPlaceholder />
          <FadeImage src={album.coverSrc} loading="lazy" />
        </div>
        <div className="min-w-0">
          <p className="text-sm truncate group-hover:underline" title={album.name}>{album.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[indexed?.year || null, plays ? `${plays} play${plays !== 1 ? "s" : ""}` : null].filter(Boolean).join(" · ") || <>&nbsp;</>}
          </p>
        </div>
      </Link>
      {indexed && (
        // A square over the cover, so the button sits in its corner and is not nested in the link
        <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-square items-end justify-end p-2">
          <AlbumPlayButton album={indexed} title={album.name} size="icon" className="pointer-events-auto size-9 pointer-coarse:size-11 rounded-full shadow-lg" />
        </div>
      )}
    </li>
  );
  if (!indexed) return tile;
  return (
    <SongContextMenu album songs={async () => (await reverbApi.getAlbum(indexed.id)).song} title={album.name}>
      {tile}
    </SongContextMenu>
  );
}
