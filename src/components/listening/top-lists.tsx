"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FadeImage } from "@/components/ui/fade-image";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ListeningStats } from "@/lib/listening-api";
import { reverbApi } from "@/lib/reverb-api";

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

export function TopLists(stats: Pick<ListeningStats, "topArtists" | "topAlbums" | "topSongs">) {
  const [kind, setKind] = useState<Kind>("artists");
  const rows = topRows(stats, kind);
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
              <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">
                <FadeImage src={reverbApi.coverArtUrl(r.albumId, THUMB_PX)} loading="lazy" />
              </div>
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
