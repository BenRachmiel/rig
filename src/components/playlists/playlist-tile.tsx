"use client";

import { useCallback } from "react";
import Link from "next/link";
import { Heart, ListMusic, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FadeImage } from "@/components/ui/fade-image";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useLoaded } from "@/hooks/use-loaded";
import { reverbApi } from "@/lib/reverb-api";
import type { PlaylistSummary, SongID3 } from "@/types/api";

const COVER_PX = 192;
/** Covers in the picture: four, or one when there are not that many albums. */
const COVERS = 4;

/** The covers of the first albums in a list. */
export function Mosaic({ songs, favorites }: { songs: SongID3[]; favorites?: boolean }) {
  const covers = [...new Set(songs.flatMap((s) => s.coverArt || []))];
  const shown = covers.slice(0, covers.length < COVERS ? 1 : COVERS);
  const Icon = favorites ? Heart : ListMusic;
  return (
    <div className={shown.length > 1 ? "grid size-full grid-cols-2" : "size-full"}>
      {shown.length === 0 && <Icon className="absolute inset-0 m-auto size-1/3 text-muted-foreground/50" />}
      {shown.map((c) => (
        <div key={c} className="relative size-full overflow-hidden">
          <FadeImage src={reverbApi.coverArtUrl(c, COVER_PX * (shown.length > 1 ? 1 : 2))} loading="lazy" />
        </div>
      ))}
    </div>
  );
}

const count = (n: number) => `${n} song${n !== 1 ? "s" : ""}`;

function Tile({ href, title, subtitle, songs, favorites }: { href: string; title: string; subtitle: string; songs: SongID3[]; favorites?: boolean }) {
  const { playSongs } = useReverbSession();
  return (
    <div className="relative min-w-0">
      <Link href={href} className="group flex flex-col gap-1.5">
        <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
          <Mosaic songs={songs} favorites={favorites} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm group-hover:underline" title={title}>{title}</p>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </Link>
      {songs.length > 0 && (
        // A square over the picture, so the button sits in its corner and is not nested in the link
        <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-square items-end justify-end p-2">
          <Button size="icon" className="pointer-events-auto size-9 rounded-full shadow-lg pointer-coarse:size-11" onClick={() => playSongs(songs)} aria-label={`Play ${title}`}>
            <Play className="fill-current" />
          </Button>
        </div>
      )}
    </div>
  );
}

export const FavoritesTile = ({ songs }: { songs: SongID3[] }) => (
  <Tile href="/favorites" title="Favorites" subtitle={count(songs.length)} songs={songs} favorites />
);

const NONE: SongID3[] = [];

export function PlaylistTile({ playlist, mine }: { playlist: PlaylistSummary; mine: boolean }) {
  const load = useCallback(() => reverbApi.getPlaylist(playlist.id), [playlist.id]);
  const songs = useLoaded(load).data?.entry ?? NONE;
  return (
    <Tile
      href={`/playlists/${encodeURIComponent(playlist.id)}`}
      title={playlist.name}
      subtitle={[count(playlist.songCount), !mine && playlist.owner].filter(Boolean).join(" · ")}
      songs={songs}
    />
  );
}
