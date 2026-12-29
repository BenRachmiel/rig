"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Pause, Play, SkipForward, X } from "lucide-react";
import { AlbumPlayButton } from "@/components/library/album-play-button";
import { LoadFailed } from "@/components/library/load-failed";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { RowMark } from "@/components/library/row-mark";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CoverWash } from "@/components/library/cover-wash";
import { PlayBar } from "@/components/library/play-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { sameAlbum, useReverbSession } from "@/contexts/reverb-session-context";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { usePlayback } from "@/contexts/playback-context";
import type { ShelfAlbum } from "@/lib/artist-albums";
import type { PlayCounts } from "@/lib/stats/query";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { formatTime } from "@/lib/utils";
import { usePlaybackStore } from "@/stores/playback-store";
import type { SongID3 } from "@/types/api";

interface PanelProps {
  album: ShelfAlbum;
  counts?: PlayCounts;
  onClose: () => void;
}

/** An album opened on the artist page: in the page on a wide screen, a bottom sheet on a phone. */
export function AlbumPanel(props: PanelProps) {
  const phone = useMediaQuery(PHONE_QUERY);

  if (phone) {
    return (
      <Sheet open onOpenChange={(open) => !open && props.onClose()}>
        <SheetContent side="bottom" showCloseButton={false} className="max-h-[80dvh] overflow-y-auto rounded-t-xl gap-0 p-4 pb-0">
          <AlbumTracks {...props} Title={SheetTitle} />
          <NowPlaying />
        </SheetContent>
      </Sheet>
    );
  }
  return <InPage {...props} />;
}

function InPage(props: PanelProps) {
  const box = useRef<HTMLDivElement>(null);

  const close = useRef(props.onClose);
  useEffect(() => { close.current = props.onClose; });

  // Escape closes from anywhere on the page, not only while focus is inside
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) close.current();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

  // Once, on opening: the page must not be pulled back here when something in it changes
  useEffect(() => {
    const el = box.current!;
    const opener = document.activeElement;
    el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    el.focus({ preventScroll: true });
    return () => {
      // Focus goes back where it was, unless it has moved on by itself
      if (document.activeElement === document.body && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div
      ref={box}
      tabIndex={-1}
      className="relative isolate overflow-hidden rounded-lg border p-4 outline-none"
    >
      <CoverWash src={props.album.coverSrc} className="h-full" />
      <AlbumTracks {...props} Title="h3" />
    </div>
  );
}

/** The sheet covers the player bar, so it carries the controls needed meanwhile. */
function NowPlaying() {
  const { song, wantsPlay, pause, resume, nextTrack } = usePlayback();
  if (!song) return <div className="h-4 shrink-0" />;
  return (
    <div className="sticky bottom-0 -mx-4 mt-2 flex items-center gap-2 border-t bg-background px-4 py-2">
      <p className="min-w-0 flex-1 truncate text-sm">{song.title}</p>
      <Button variant="ghost" size="icon" className="size-11" onClick={() => (wantsPlay ? pause() : resume())} aria-label={wantsPlay ? "Pause" : "Resume"}>
        {wantsPlay ? <Pause className="fill-current" /> : <Play className="fill-current" />}
      </Button>
      <Button variant="ghost" size="icon" className="size-11" onClick={nextTrack} aria-label="Next track">
        <SkipForward />
      </Button>
    </div>
  );
}

function AlbumTracks({ album, counts, onClose, Title }: PanelProps & { Title: React.ElementType }) {
  const { indexed } = album;
  const { loadAlbum, pending } = useReverbSession();
  const playing = usePlaybackStore((s) => s.song);
  const [songs, setSongs] = useState<SongID3[] | null>(null);
  const id = indexed?.id;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const most = Math.max(0, ...(songs ?? []).map((s) => counts?.get(s.id) ?? 0));

  useEffect(() => {
    if (!id) return;
    let current = true;
    reverbApi.getAlbum(id).then(
      (found) => { if (current) setSongs(found.song); },
      (e) => {
        if (!current) return;
        setFailed(true);
        reportError("Could not load the tracks")(e);
      },
    );
    return () => { current = false; };
  }, [id, attempt]);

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
          <Link href={album.href} className="text-sm underline text-muted-foreground hover:text-foreground pointer-coarse:inline-block pointer-coarse:py-2">
            Album page
          </Link>
        </div>
        {indexed && (
          <AlbumPlayButton album={indexed} size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" text />
        )}
        <Button variant="ghost" size="icon" className="pointer-coarse:size-11" onClick={onClose} aria-label="Close album">
          <X />
        </Button>
      </div>

      {!indexed ? (
        <p className="text-sm text-muted-foreground">Not indexed yet, so it cannot be played from here.</p>
      ) : failed ? (
        <LoadFailed what="the tracks" onRetry={() => { setFailed(false); setAttempt(attempt + 1); }} />
      ) : !songs ? (
        <div className="flex flex-col gap-2" aria-busy>
          {Array.from({ length: Math.min(indexed.songCount, 8) }, (_, i) => <Skeleton key={i} className="h-8" />)}
        </div>
      ) : (
        <ol className="border-t md:columns-2 md:gap-6">
          {songs.map((song, index) => {
            const current = playing?.id === song.id;
            const menu = { songs: async () => [song], title: song.title, play: () => loadAlbum(indexed.artist, indexed.name, index, false) };
            return (
              <SongContextMenu key={song.id} {...menu}>
                <li className="flex items-center border-b break-inside-avoid">
                  <button
                    onClick={() => play(index)}
                    aria-current={current}
                    className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent aria-[current=true]:bg-accent"
                  >
                    <span className="w-6 shrink-0 font-mono text-muted-foreground">
                      <RowMark current={current} pending={sameAlbum(pending, indexed) && pending?.startIndex === index}>
                        {song.track || index + 1}
                      </RowMark>
                    </span>
                    <span className="flex-1 min-w-0 break-words">{song.title}</span>
                    {most > 0 && <PlayBar plays={counts?.get(song.id) ?? 0} max={most} />}
                    <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatTime(song.duration)}</span>
                  </button>
                  <SongMenu {...menu} />
                </li>
              </SongContextMenu>
            );
          })}
        </ol>
      )}
    </div>
  );
}
