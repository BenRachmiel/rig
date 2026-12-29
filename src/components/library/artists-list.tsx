import Link from "next/link";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { artistMenu, SongContextMenu } from "@/components/library/song-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { libraryHref } from "@/lib/album-path";
import type { LibraryEntry } from "@/types/api";

const GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-4";
const SKELETONS = 20;
const PHOTO_PX = 192;

interface ArtistsListProps {
  /** Null while loading. */
  artists: LibraryEntry[] | null;
  filter: string;
  /** Artist folder -> photo id. */
  photos: Map<string, string>;
}

export function ArtistsList({ artists, filter, photos }: ArtistsListProps) {
  if (!artists) {
    return (
      <div className={GRID} aria-busy>
        {Array.from({ length: SKELETONS }, (_, i) => <Skeleton key={i} className="h-13 my-px" />)}
      </div>
    );
  }

  const wanted = filter.trim().toLowerCase();
  const shown = artists.filter((a) => a.name.toLowerCase().includes(wanted));
  if (shown.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-8">
        {artists.length === 0 ? "No artists yet" : `No artist matches "${filter.trim()}"`}
      </p>
    );
  }

  return (
    <div className={GRID}>
      {shown.map((a) => (
        <SongContextMenu key={a.name} {...artistMenu(a.name)}>
          <Link href={libraryHref(a.name)} className="flex items-center gap-2.5 border-b py-1.5 text-sm hover:bg-accent transition-colors">
            <ArtistPhoto coverArt={photos.get(a.name)} px={PHOTO_PX} className="size-10" />
            <span className="truncate">{a.name}</span>
          </Link>
        </SongContextMenu>
      ))}
    </div>
  );
}
