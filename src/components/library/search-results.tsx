"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Music, Disc3, User } from "lucide-react";
import { albumIdHref } from "@/lib/album-path";
import { SongContextMenu, SongMenu, songsIn } from "@/components/library/song-menu";
import { TextHits } from "@/components/library/text-hits";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import type { SearchResult } from "@/lib/library-api";

/** What the library has for a query, a moment after it was last changed. Until then, what the one before found. */
export function useLibrarySearch(query: string) {
  const [results, setResults] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(true);
  const [answered, setAnswered] = useState("");

  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await libraryApi.searchLibrary(query);
        if (current) setResults(found);
      } catch (e) {
        if (!current) return;
        setResults(null);
        reportError("Search failed")(e);
      } finally {
        if (current) {
          setSearching(false);
          setAnswered(query);
        }
      }
    }, 300);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  const found = results !== null && results.artists.length + results.albums.length + results.songs.length > 0;
  return { results, found, searching, upToDate: answered === query };
}

/** The library's answer to a query, which is not empty. */
export function SearchResults({ query }: { query: string }) {
  const { results, found, searching } = useLibrarySearch(query);

  return (
    <div className="flex flex-col gap-4">
      {searching && (
        <p className="text-xs text-muted-foreground text-center py-4">
          Searching...
        </p>
      )}

      {!searching && results && !found && (
        <p className="text-xs text-muted-foreground text-center py-4">
          No matching names
        </p>
      )}

      {results && found && (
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
              {results.albums.map((a) => {
                const menu = { album: true, songs: songsIn(a.id), title: a.name };
                return (
                  <SongContextMenu key={a.id} {...menu}>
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
                      <SongMenu {...menu} />
                    </div>
                  </SongContextMenu>
                );
              })}
            </ResultSection>
          )}

          {results.songs.length > 0 && (
            <ResultSection icon={Music} title="Songs">
              {results.songs.map((s) => {
                const menu = { songs: songsIn(s.albumId, s.id), title: s.title };
                return (
                  <SongContextMenu key={s.id} {...menu}>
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
                      <SongMenu {...menu} />
                    </div>
                  </SongContextMenu>
                );
              })}
            </ResultSection>
          )}
        </div>
      )}

      <TextHits query={query} shown={results?.songs ?? []} />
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
