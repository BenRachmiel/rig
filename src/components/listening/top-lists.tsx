"use client";

import { use, useCallback, useState } from "react";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { albumMenu, artistMenu, songsIn } from "@/components/library/song-menu";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FadeImage } from "@/components/ui/fade-image";
import { useLoaded } from "@/hooks/use-loaded";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DashboardStats } from "@/lib/listening";
import { Artwork } from "./artwork";
import { Playable } from "./playable";

type Kind = "artists" | "albums" | "songs";
interface Row {
  key: string;
  title: string;
  subtitle?: string;
  albumId: string;
  plays: number;
}

const THUMB_PX = 96;
/** Photos are often wide and cropped to a circle, so more is asked for. */
const PHOTO_PX = 192;

export function topRows(stats: Pick<DashboardStats, "topArtists" | "topAlbums" | "topSongs">, kind: Kind): Row[] {
  switch (kind) {
    case "artists":
      return stats.topArtists.map((a) => ({ key: a.id, title: a.name, albumId: a.albumId, plays: a.plays }));
    case "albums":
      return stats.topAlbums.map((a) => ({ key: a.id, title: a.name, subtitle: a.artist, albumId: a.id, plays: a.plays }));
    case "songs":
      return stats.topSongs.map((s) => ({ key: s.id, title: s.title, subtitle: s.artist, albumId: s.albumId, plays: s.plays }));
  }
}

const thingOf = (kind: Kind, { key, title, albumId }: Row) =>
  kind === "artists" ? artistMenu(title) : kind === "albums" ? albumMenu(albumId, title) : { title, songs: songsIn(albumId, key) };

/** Artist names to photos, and the listed songs' places on their albums. Both are extras: none until they arrive. */
function useExtras(songs: DashboardStats["topSongs"]) {
  const { artistPhotos, placesOn } = use(Artwork);
  const photos = useLoaded(artistPhotos);
  const ids = [...new Set(songs.map((s) => s.albumId))].join();
  const loadPlaces = useCallback(() => placesOn(ids ? ids.split(",") : []), [ids, placesOn]);
  return {
    /** An artist's picture, else the album given; neither while the pictures are on their way. */
    artistArt: (name: string, albumId: string) =>
      photos.data ? (photos.data.get(name) ?? albumId) : photos.error ? albumId : undefined,
    places: useLoaded(loadPlaces).data,
  };
}

const NO_SONGS: DashboardStats["topSongs"] = [];

export function TopLists(stats: Pick<DashboardStats, "topArtists" | "topAlbums" | "topSongs">) {
  const [kind, setKind] = useState<Kind>("artists");
  // Places take a request per album, so they wait until the songs are first looked at
  const [wantsPlaces, setWantsPlaces] = useState(false);
  const { coverUrl } = use(Artwork);
  const rows = topRows(stats, kind);
  const { artistArt, places } = useExtras(wantsPlaces ? stats.topSongs : NO_SONGS);
  const max = Math.max(1, ...rows.map((r) => r.plays));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Top {kind}</CardTitle>
        <Tabs
          value={kind}
          onValueChange={(v) => {
            setKind(v as Kind);
            if (v === "songs") setWantsPlaces(true);
          }}
        >
          <TabsList>
            <TabsTrigger value="artists">Artists</TabsTrigger>
            <TabsTrigger value="albums">Albums</TabsTrigger>
            <TabsTrigger value="songs">Songs</TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => {
            const src = coverUrl(r.albumId, THUMB_PX);
            return (
              <Playable key={r.key} {...thingOf(kind, r)}>
                <li className="flex items-center gap-3">
                  <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i + 1}</span>
                  {kind === "artists" ? (
                    <ArtistPhoto coverArt={artistArt(r.title, r.albumId)} px={PHOTO_PX} className="size-11" />
                  ) : (
                    <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                      {src && <FadeImage src={src} loading="lazy" />}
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
              </Playable>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
