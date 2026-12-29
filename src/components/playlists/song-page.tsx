"use client";

import { Play, Shuffle } from "lucide-react";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { SongList } from "@/components/playback/song-list";
import { Mosaic } from "@/components/playlists/playlist-tile";
import { Button } from "@/components/ui/button";
import { useReverbSession } from "@/contexts/reverb-session-context";
import type { QueueItem } from "@/app/reverb/reducer";
import { formatTime } from "@/lib/utils";
import { usePlaybackStore } from "@/stores/playback-store";

interface SongPageProps {
  title: string;
  kind: string;
  items: QueueItem[];
  favorites?: boolean;
  /** What to say when there is nothing in it. */
  empty: string;
  onRemove?: (key: number) => void;
  onMove?: (key: number, before: number | null) => void;
  /** Beside the play buttons. */
  actions?: React.ReactNode;
}

/** A list of songs from anywhere in the library: a playlist, or the favorites. */
export function SongPage({ title, kind, items, favorites, empty, onRemove, onMove, actions }: SongPageProps) {
  const { playSongs } = useReverbSession();
  const playing = usePlaybackStore((s) => s.song?.id);
  const songs = items.map((i) => i.song);
  const menu = { kind: "playlist" as const, title, songs: async () => songs, here: true };
  const seconds = songs.reduce((sum, s) => sum + s.duration, 0);

  return (
    <div className="page flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4 md:gap-6">
        <SongContextMenu {...menu}>
          <div className="relative size-28 shrink-0 overflow-hidden rounded-md border bg-muted shadow-2xl md:size-56">
            <Mosaic songs={songs} favorites={favorites} />
          </div>
        </SongContextMenu>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <SongContextMenu {...menu}>
            <h1 className="self-start break-words text-2xl font-bold tracking-tight md:text-5xl">{title}</h1>
          </SongContextMenu>
          <p className="font-mono text-xs uppercase text-muted-foreground">
            {[kind, `${songs.length} song${songs.length !== 1 ? "s" : ""}`, seconds > 0 && formatTime(seconds)].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" disabled={!songs.length} onClick={() => playSongs(songs)}>
              <Play className="mr-1.5 h-3.5 w-3.5 fill-current" />
              Play
            </Button>
            <Button variant="outline" size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" disabled={!songs.length} onClick={() => playSongs(songs, { shuffle: true })}>
              <Shuffle className="mr-1.5 h-3.5 w-3.5" />
              Shuffle
            </Button>
            {actions}
            <SongMenu {...menu} />
          </div>
        </div>
      </div>
      {songs.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <SongList
          name={title}
          items={items}
          current={songs.findIndex((s) => s.id === playing)}
          onSelect={(startIndex) => playSongs(songs, { startIndex })}
          onRemove={onRemove}
          onMove={onMove}
        />
      )}
    </div>
  );
}
