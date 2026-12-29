"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Search, X, Music, Disc3, User } from "lucide-react";
import { albumIdHref } from "@/lib/album-path";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { reverbApi } from "@/lib/reverb-api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TextHits } from "@/components/library/text-hits";
import * as libraryApi from "@/lib/library-api";
import { useLibraryStore } from "@/stores/library-store";
import { reportError } from "@/lib/report-error";
import type { SearchResult } from "@/lib/library-api";

/** Shows `children` until something is typed. */
export function LibrarySearch({ children }: { children: React.ReactNode }) {
  const query = useLibraryStore((s) => s.query);
  const setQuery = useLibraryStore((s) => s.setQuery);
  const [results, setResults] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults(null);
      setSearching(false);
      return;
    }

    let current = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await libraryApi.searchLibrary(query.trim());
        if (current) setResults(found);
      } catch (e) {
        if (!current) return;
        setResults(null);
        reportError("Search failed")(e);
      } finally {
        if (current) setSearching(false);
      }
    }, 300);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  const hasResults =
    results &&
    (results.artists.length > 0 ||
      results.albums.length > 0 ||
      results.songs.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names, lyrics, genres, years..."
          className="pl-8 pr-8"
          aria-label="Search library"
        />
        {query && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute right-1.5 top-1/2 -translate-y-1/2"
            onClick={() => setQuery("")}
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {!query.trim() && children}

      {query.trim() && searching && (
        <p className="text-xs text-muted-foreground text-center py-4">
          Searching...
        </p>
      )}

      {query.trim() && !searching && results && !hasResults && (
        <p className="text-xs text-muted-foreground text-center py-4">
          No matching names
        </p>
      )}

      {query.trim() && hasResults && (
        <div className="flex flex-col gap-4">
          {results.artists.length > 0 && (
            <ResultSection icon={User} title="Artists">
              {results.artists.map((a) => (
                <Link
                  key={a.id}
                  href={`/library/${encodeURIComponent(a.name)}`}
                  className="flex items-center justify-between border-b px-3 py-2 hover:bg-accent transition-colors"
                >
                  <span className="text-sm truncate">{a.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0 ml-2">
                    {a.albumCount} album{a.albumCount !== 1 ? "s" : ""}
                  </span>
                </Link>
              ))}
            </ResultSection>
          )}

          {results.albums.length > 0 && (
            <ResultSection icon={Disc3} title="Albums">
              {results.albums.map((a) => (
                <SongContextMenu key={a.id} album songs={async () => (await reverbApi.getAlbum(a.id)).song} title={a.name}>
                  <div className="flex items-center border-b">
                  <Link
                    href={albumIdHref(a.id)}
                    className="flex min-w-0 flex-1 items-center justify-between px-3 py-2 hover:bg-accent transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm truncate">{a.name}</span>
                      <span className="text-xs text-muted-foreground truncate">
                        {a.artist}
                        {a.year ? ` \u00b7 ${a.year}` : ""}
                      </span>
                    </div>
                  </Link>
                  <SongMenu album songs={async () => (await reverbApi.getAlbum(a.id)).song} title={a.name} />
                  </div>
                </SongContextMenu>
              ))}
            </ResultSection>
          )}

          {results.songs.length > 0 && (
            <ResultSection icon={Music} title="Songs">
              {results.songs.map((s) => (
                <SongContextMenu key={s.id} songs={async () => (await reverbApi.getAlbum(s.albumId)).song.filter((o) => o.id === s.id)} title={s.title}>
                  <div className="flex items-center border-b">
                  <Link
                    href={albumIdHref(s.albumId)}
                    className="flex min-w-0 flex-1 items-center justify-between px-3 py-2 hover:bg-accent transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm truncate">{s.title}</span>
                      <span className="text-xs text-muted-foreground truncate">
                        {s.artist} · {s.album}
                      </span>
                    </div>
                  </Link>
                  <SongMenu songs={async () => (await reverbApi.getAlbum(s.albumId)).song.filter((o) => o.id === s.id)} title={s.title} />
                  </div>
                </SongContextMenu>
              ))}
            </ResultSection>
          )}
        </div>
      )}

      {query.trim() && <TextHits query={query.trim()} shown={results?.songs ?? []} />}
    </div>
  );
}

function ResultSection({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1.5 border-b pb-1.5 text-xs text-muted-foreground uppercase tracking-wider">
        <Icon className="h-3 w-3" />
        {title}
      </div>
      {children}
    </div>
  );
}
