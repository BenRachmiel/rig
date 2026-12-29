"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SongContextMenu, songsOf } from "@/components/library/song-menu";
import { libraryHref } from "@/lib/album-path";
import type { Hit } from "@/lib/search";
import { readJson } from "@/lib/read-json";

const WAIT_MS = 300;

/** Where a file's album page is, or its artist's when it sits in no album folder. */
export const pageOf = (path: string) => {
  const [artist, album] = path.split("/").slice(0, -1);
  return libraryHref(artist ?? "", album);
};

/** The song of a match. preamp goes by the album's tag, and by the folder where there is none. */
export const songAt = ({ path, album }: Pick<Hit, "path" | "album">) => {
  const [artist, folder] = path.split("/").slice(0, -1);
  return songsOf(artist ?? "", album || (folder ?? ""), path);
};

const same = (title: string, artist: string) => `${title}|${artist}`.toLowerCase();

/**
 * Matches in the lyrics, or in tags that the library's own search does not look at. `shown` is what that
 * one found, so that a song is not listed twice. Null until there is an answer.
 */
export function useTextHits(query: string, shown: { title: string; artist: string }[]) {
  const [answer, setAnswer] = useState<{ query: string; hits: Hit[]; indexing: boolean } | null>(null);

  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const found = await readJson<{ hits: Hit[]; indexing: boolean }>(
          await fetch(`/api/library/search?${new URLSearchParams({ q: query })}`),
        );
        if (current) setAnswer({ query, ...found });
      } catch (e) {
        // The other search stands without this one
        console.warn("no lyrics search", e);
      }
    }, WAIT_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  if (answer?.query !== query) return null;
  const listed = new Set(shown.map((s) => same(s.title, s.artist)));
  const hits = answer.hits.filter((h) => h.lyric !== null || !listed.has(same(h.title, h.artist)));
  return { hits, indexing: answer.indexing };
}

export function TextHits({ query, shown }: { query: string; shown: { title: string; artist: string }[] }) {
  const answer = useTextHits(query, shown);
  if (!answer) return null;
  const { hits, indexing } = answer;

  return (
    <section className="flex flex-col" aria-label="In lyrics and tags">
      {(hits.length > 0 || indexing) && (
        <h2 className="border-b pb-1.5 text-xs uppercase tracking-wider text-muted-foreground">In lyrics and tags</h2>
      )}
      {indexing && (
        <p className="py-2 text-xs text-muted-foreground" role="status">Still indexing, so some matches may be missing.</p>
      )}
      {hits.map((h) => (
        <SongContextMenu key={h.path} songs={songAt(h)} title={h.title}>
          <Link href={pageOf(h.path)} className="flex min-w-0 flex-col border-b px-3 py-2 transition-colors hover:bg-accent">
            <span className="truncate text-sm">{h.title}</span>
            <span className="truncate text-xs text-muted-foreground">
              {[h.artist, h.album, h.year, h.genre].filter(Boolean).join(" · ")}
            </span>
            {h.lyric && <span className="truncate text-xs italic">{h.lyric}</span>}
          </Link>
        </SongContextMenu>
      ))}
    </section>
  );
}
