"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Music, Disc3, User } from "lucide-react";
import { albumIdHref, libraryHref } from "@/lib/album-path";
import { albumMenu, artistMenu, SongContextMenu, SongMenu, songsIn, type Thing } from "@/components/library/song-menu";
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
                <Result key={a.id} thing={artistMenu(a.name)} href={libraryHref(a.name)} about={`${a.albumCount} album${a.albumCount !== 1 ? "s" : ""}`} />
              ))}
            </ResultSection>
          )}

          {results.albums.length > 0 && (
            <ResultSection icon={Disc3} title="Albums">
              {results.albums.map((a) => (
                <Result key={a.id} thing={albumMenu(a.id, a.name)} href={albumIdHref(a.id)} about={[a.artist, a.year].filter(Boolean).join(" · ")} />
              ))}
            </ResultSection>
          )}

          {results.songs.length > 0 && (
            <ResultSection icon={Music} title="Songs">
              {results.songs.map((s) => (
                <Result key={s.id} thing={{ songs: songsIn(s.albumId, s.id), title: s.title }} href={albumIdHref(s.albumId)} about={`${s.artist} · ${s.album}`} />
              ))}
            </ResultSection>
          )}
        </div>
      )}

      <TextHits query={query} shown={results?.songs ?? []} />
    </div>
  );
}

function Result({ thing, href, about }: { thing: Thing; href: string; about: string }) {
  return (
    <SongContextMenu {...thing}>
      <div className="flex items-center border-b">
        <Link href={href} className="flex min-w-0 flex-1 flex-col px-3 py-2 transition-colors hover:bg-accent">
          <span className="truncate text-sm">{thing.title}</span>
          <span className="truncate text-xs text-muted-foreground">{about}</span>
        </Link>
        <SongMenu {...thing} />
      </div>
    </SongContextMenu>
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
