"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AudioLines, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CoverWash } from "@/components/library/cover-wash";
import { PlayBar } from "@/components/library/play-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useLoaded } from "@/hooks/use-loaded";
import type { ShelfAlbum } from "@/lib/artist-albums";
import { loadPlays } from "@/lib/my-plays";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { formatTime } from "@/lib/utils";
import { usePlaybackStore } from "@/stores/playback-store";
import type { SongID3 } from "@/types/api";

/** An album opened on the artist page: in the page on a wide screen, a bottom sheet on a phone. */
export function AlbumPanel({ album, onClose }: { album: ShelfAlbum; onClose: () => void }) {
  const phone = useMediaQuery(PHONE_QUERY);

  if (phone) {
    return (
      <Sheet open onOpenChange={(open) => !open && onClose()}>
        <SheetContent side="bottom" showCloseButton={false} className="max-h-[80dvh] overflow-y-auto rounded-t-xl gap-0 p-4">
          <AlbumTracks album={album} onClose={onClose} Title={SheetTitle} />
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <div
      ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
      className="relative isolate overflow-hidden rounded-lg border p-4"
    >
      <CoverWash src={album.coverSrc} className="h-full" />
      <AlbumTracks album={album} onClose={onClose} Title="h3" />
    </div>
  );
}

function AlbumTracks({ album, onClose, Title }: {
  album: ShelfAlbum;
  onClose: () => void;
  Title: React.ElementType;
}) {
  const { indexed } = album;
  const { loadAlbum } = useReverbSession();
  const playing = usePlaybackStore((s) => s.song);
  const [songs, setSongs] = useState<SongID3[] | null>(null);
  const id = indexed?.id;
  const counts = useLoaded(loadPlays).data;
  const most = Math.max(0, ...(songs ?? []).map((s) => counts?.get(s.id) ?? 0));

  useEffect(() => {
    if (!id) return;
    let current = true;
    reverbApi.getAlbum(id).then(
      (found) => { if (current) setSongs(found.song); },
      (e) => { if (current) reportError("Could not load the tracks")(e); },
    );
    return () => { current = false; };
  }, [id]);

  const play = (index: number) => indexed && loadAlbum(indexed.artist, indexed.name, index);
  const meta = indexed && [indexed.year || null, `${indexed.songCount} track${indexed.songCount !== 1 ? "s" : ""}`, formatTime(indexed.duration)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <Title className="text-lg font-semibold break-words">{album.name}</Title>
          {meta && <p className="font-mono text-xs uppercase text-muted-foreground">{meta}</p>}
          <Link href={album.href} className="text-sm underline text-muted-foreground hover:text-foreground">
            Album page
          </Link>
        </div>
        {indexed && (
          <Button size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={() => play(0)}>
            <Play className="h-3.5 w-3.5 mr-1.5 fill-current" />
            Play
          </Button>
        )}
        <Button variant="ghost" size="icon" className="pointer-coarse:size-11" onClick={onClose} aria-label="Close album">
          <X />
        </Button>
      </div>

      {!indexed ? (
        <p className="text-sm text-muted-foreground">Not indexed yet, so it cannot be played from here.</p>
      ) : !songs ? (
        <div className="flex flex-col gap-2" aria-busy>
          {Array.from({ length: Math.min(indexed.songCount, 8) }, (_, i) => <Skeleton key={i} className="h-8" />)}
        </div>
      ) : (
        <ol className="border-t md:columns-2 md:gap-6">
          {songs.map((song, index) => {
            const current = playing?.id === song.id;
            return (
              <li key={song.id} className="border-b break-inside-avoid">
                <button
                  onClick={() => play(index)}
                  aria-current={current}
                  className="flex w-full items-center gap-3 px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent aria-[current=true]:bg-accent"
                >
                  <span className="w-6 shrink-0 font-mono text-muted-foreground">
                    {current ? <AudioLines className="size-4" aria-label="Now playing" /> : song.track || index + 1}
                  </span>
                  <span className="flex-1 min-w-0 break-words">{song.title}</span>
                  {most > 0 && <PlayBar plays={counts?.get(song.id) ?? 0} max={most} />}
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatTime(song.duration)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
