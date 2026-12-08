import Link from "next/link";
import type { LibraryEntry } from "@/types/api";

export function ArtistsList({ artists }: { artists: LibraryEntry[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
      {artists.map((a) => (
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
