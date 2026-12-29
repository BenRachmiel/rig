import Link, { useLinkStatus } from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { albumMenu, SongContextMenu } from "@/components/library/song-menu";
import { buttonVariants } from "@/components/ui/button";
import type { ShelfAlbum } from "@/lib/artist-albums";
import { cn } from "@/lib/utils";

/** A spinner while the link it is in is being followed. */
function Arrow({ icon: Icon }: { icon: typeof ChevronLeft }) {
  return useLinkStatus().pending ? <Loader2 className="animate-spin" /> : <Icon />;
}

/** The albums released before and after this one. `albums` are newest first, as on the shelf. */
export function AlbumNeighbours({ albums, current }: { albums: ShelfAlbum[]; current: string }) {
  const at = albums.findIndex((a) => a.name === current);
  if (at < 0 || albums.length < 2) return null;
  const older = albums[at + 1];
  const newer = albums[at - 1];
  const link = (album: ShelfAlbum, label: string, side: "before" | "after") => {
    const to = (
      <Link
        href={album.href}
        aria-label={`${label}: ${album.name}`}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 gap-1 rounded-full bg-background/40 pointer-coarse:min-h-11", side === "after" && "ml-auto")}
      >
        {side === "before" && <Arrow icon={ChevronLeft} />}
        <span className="max-w-40 truncate">{[album.name, album.indexed?.year || null].filter(Boolean).join(" · ")}</span>
        {side === "after" && <Arrow icon={ChevronRight} />}
      </Link>
    );
    return album.indexed ? <SongContextMenu {...albumMenu(album.indexed.id, album.name)}>{to}</SongContextMenu> : to;
  };
  return (
    <nav className="flex gap-2" aria-label="Other albums">
      {older && link(older, "Earlier album", "before")}
      {newer && link(newer, "Later album", "after")}
    </nav>
  );
}
