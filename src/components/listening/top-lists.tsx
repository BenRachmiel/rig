"use client";

import { useCallback, useState } from "react";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FadeImage } from "@/components/ui/fade-image";
import { useLoaded } from "@/hooks/use-loaded";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ListeningStats } from "@/lib/listening-api";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumWithSongsID3 } from "@/types/api";

type Kind = "artists" | "albums" | "songs";
interface Row {
  key: string;
  title: string;
  subtitle?: string;
  albumId: string;
  plays: number;
}

const THUMB_PX = 96;

export function topRows(stats: Pick<ListeningStats, "topArtists" | "topAlbums" | "topSongs">, kind: Kind): Row[] {
  switch (kind) {
    case "artists":
      return stats.topArtists.map((a) => ({ key: a.id, title: a.name, albumId: a.albumId, plays: a.plays }));
    case "albums":
      return stats.topAlbums.map((a) => ({ key: a.id, title: a.name, subtitle: a.artist, albumId: a.id, plays: a.plays }));
    case "songs":
      return stats.topSongs.map((s) => ({ key: s.id, title: s.title, subtitle: s.artist, albumId: s.albumId, plays: s.plays }));
  }
}

/** Song id → "track/of how many" on its disc. A song without a track number has none. */
export function trackPlaces(albums: Pick<AlbumWithSongsID3, "song">[]): Map<string, string> {
  return new Map(albums.flatMap(({ song }) => song.flatMap((s): [string, string][] => {
    if (!s.track) return [];
    const disc = song.filter((other) => (other.discNumber || 1) === (s.discNumber || 1));
    // The highest number counts too: a file missing from the library still has its place
    return [[s.id, `${s.track}/${Math.max(disc.length, ...disc.map((other) => other.track || 0))}`]];
  })));
}

/** Artist names to photos, and the listed songs' places on their albums. Both are extras: none until they arrive. */
function useArtwork(songs: ListeningStats["topSongs"]) {
  const photos = useLoaded(reverbApi.artistPhotos).data;
  const ids = [...new Set(songs.map((s) => s.albumId))].join();
  const loadPlaces = useCallback(async () => {
    const albums = ids ? ids.split(",").map((id) => reverbApi.getAlbum(id)) : [];
    // One album gone since it was played must not cost the others theirs
    const found = await Promise.allSettled(albums);
    return trackPlaces(found.flatMap((a) => (a.status === "fulfilled" ? [a.value] : [])));
  }, [ids]);
  return { photos, places: useLoaded(loadPlaces).data };
}

export function TopLists(stats: Pick<ListeningStats, "topArtists" | "topAlbums" | "topSongs">) {
  const [kind, setKind] = useState<Kind>("artists");
  const rows = topRows(stats, kind);
  const { photos, places } = useArtwork(stats.topSongs);
  const max = Math.max(1, ...rows.map((r) => r.plays));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Top {kind}</CardTitle>
        <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
          <TabsList>
            <TabsTrigger value="artists">Artists</TabsTrigger>
            <TabsTrigger value="albums">Albums</TabsTrigger>
            <TabsTrigger value="songs">Songs</TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.key} className="flex items-center gap-3">
              <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i + 1}</span>
              {kind === "artists" ? (
                // Without a photo, their most-played album stands in
                <ArtistPhoto coverArt={photos?.get(r.title) ?? r.albumId} px={THUMB_PX} className="size-11" />
              ) : (
                <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                  <FadeImage src={reverbApi.coverArtUrl(r.albumId, THUMB_PX)} loading="lazy" />
                  {kind === "songs" && places?.has(r.key) && (
                    <span className="absolute right-0 bottom-0 rounded-tl bg-background/80 px-1 text-[9px] leading-3 tabular-nums">
                      {places.get(r.key)}
                    </span>
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{r.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{r.plays} plays</span>
                </div>
                {r.subtitle && <div className="truncate text-xs text-muted-foreground">{r.subtitle}</div>}
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(r.plays / max) * 100}%` }} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
