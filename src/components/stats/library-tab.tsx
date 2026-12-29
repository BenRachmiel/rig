"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { albumMenu, artistMenu } from "@/components/library/song-menu";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { loadPlayCounts, loadSongs } from "@/lib/stats/library-data";
import { answer, DEFAULT_QUERY, fromParams, MEASURES, presets, toParams, type LibrarySong, type PlayCounts, type Query } from "@/lib/stats/query";
import { BarList } from "./bar-list";
import { LineView } from "./line-view";
import { QueryControls } from "./query-controls";
import { SongTable } from "./song-table";

const NO_COUNTS: PlayCounts = new Map();

const formatValue = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** Whether an answer would be wrong without the play counts. */
export const needsPlays = (q: Query) => q.played !== "any" || (q.view !== "songs" && q.measure === "plays");

const distinct = (songs: LibrarySong[], field: "genre" | "suffix") =>
  [...new Set(songs.map((s) => s[field]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));

/** Puts a question in the address, so that it can be bookmarked and survives a reload. */
function ask(query: Query) {
  const params = toParams(query);
  params.set("tab", "library");
  window.history.replaceState(null, "", `?${params}`);
}

export function LibraryTab({ user }: { user: string }) {
  const params = useSearchParams();
  const query = useMemo(() => fromParams(params), [params]);
  const [library, setLibrary] = useState<{ songs?: LibrarySong[]; error?: string }>({});
  const [plays, setPlays] = useState<{ key: string; counts?: PlayCounts; error?: string }>({ key: "" });
  const key = JSON.stringify([query.playsFrom, query.playsTo, user]);

  useEffect(() => {
    loadSongs()
      .then((songs) => setLibrary({ songs }))
      .catch((e: Error) => setLibrary({ error: e.message }));
  }, []);

  useEffect(() => {
    let current = true;
    const [from, to, whose] = JSON.parse(key) as [string, string, string];
    loadPlayCounts(from, to, whose || undefined)
      .then((counts) => current && setPlays({ key, counts }))
      .catch((e: Error) => current && setPlays({ key, error: e.message }));
    return () => {
      current = false;
    };
  }, [key]);

  const { songs } = library;
  const counted = plays.key === key ? plays : null;
  const ready = songs && (counted || !needsPlays(query));
  const result = useMemo(() => (songs ? answer(songs, counted?.counts ?? NO_COUNTS, query) : null), [songs, counted, query]);
  const genres = useMemo(() => distinct(songs ?? [], "genre"), [songs]);
  const formats = useMemo(() => distinct(songs ?? [], "suffix"), [songs]);
  const failed = library.error ?? (needsPlays(query) ? counted?.error : undefined);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {presets().map((p) => {
          const target = { ...DEFAULT_QUERY, ...p.query };
          const on = toParams(target).toString() === toParams(query).toString();
          return (
            <Button key={p.name} size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => ask(target)}>
              {p.name}
            </Button>
          );
        })}
      </div>
      <QueryControls query={query} genres={genres} formats={formats} onChange={(change) => ask({ ...query, ...change })} />

      {failed ? (
        <p className="text-sm text-destructive">Could not load the library stats: {failed}</p>
      ) : !ready || !result ? (
        <Skeleton className="h-64" />
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">{result.songs.length.toLocaleString()} songs match</p>
            {!result.songs.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {query.rating && !songs.some((s) => s.userRating)
                  ? "No song has a rating from you yet. Rate songs from a Subsonic app and they show up here."
                  : "Nothing matches."}
              </p>
            ) : query.view === "songs" ? (
              <SongTable songs={result.songs} plays={!!counted?.counts} />
            ) : query.view === "line" ? (
              <LineView rows={result.rows} label={MEASURES[query.measure]} format={formatValue} />
            ) : (
              <BarList
                rows={result.rows}
                format={formatValue}
                thingOf={query.group === "artist" ? (r) => artistMenu(r.label) : query.group === "album" ? (r) => albumMenu(r.key, r.label) : undefined}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
