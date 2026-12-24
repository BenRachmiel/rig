import Link from "next/link";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { Skeleton } from "@/components/ui/skeleton";
import type { LibraryEntry } from "@/types/api";

const GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2";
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
        {Array.from({ length: SKELETONS }, (_, i) => <Skeleton key={i} className="h-13.5 rounded-lg" />)}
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
        <Link
          key={a.name}
          href={`/library/${encodeURIComponent(a.name)}`}
          className="flex items-center gap-2.5 rounded-lg border bg-card p-1.5 text-sm hover:bg-accent transition-colors"
        >
          <ArtistPhoto coverArt={photos.get(a.name)} px={PHOTO_PX} className="size-10" />
          <span className="truncate">{a.name}</span>
        </Link>
      ))}
    </div>
  );
}
