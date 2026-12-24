import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import type { LibraryEntry } from "@/types/api";

const GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2";
const SKELETONS = 20;

interface ArtistsListProps {
  /** Null while loading. */
  artists: LibraryEntry[] | null;
  filter: string;
}

export function ArtistsList({ artists, filter }: ArtistsListProps) {
  if (!artists) {
    return (
      <div className={GRID} aria-busy>
        {Array.from({ length: SKELETONS }, (_, i) => <Skeleton key={i} className="h-9.5 pointer-coarse:h-11.5 rounded-lg" />)}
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
          className="rounded-lg border bg-card px-3 py-2 pointer-coarse:py-3 text-sm hover:bg-accent transition-colors truncate"
        >
          {a.name}
        </Link>
      ))}
    </div>
  );
}
