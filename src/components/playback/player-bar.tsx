"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Captions, Heart, Maximize2, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useWaveform } from "@/hooks/use-waveform";
import { SeekBar } from "@/components/reverb/seek-bar";
import { SyncedLyrics } from "@/components/reverb/synced-lyrics";
import { FadeImage } from "@/components/ui/fade-image";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";

const ART_PX = 128;
const BUTTON = "size-11 shrink-0 rounded-full flex items-center justify-center hover:bg-accent transition-colors";

/** The album that is on, docked under every page but Reverb, which is the full player. */
export function PlayerBar() {
  const pathname = usePathname();
  const engine = usePlayback();
  const { state, dispatch, end } = useReverbSession();
  const isMobile = useMediaQuery("(max-width: 860px)");
  const [lyrics, setLyrics] = useState(false);
  const { song, isPlaying } = engine;
  const peaks = useWaveform(song, engine.buffered, engine.position);
  const [starred, toggleStar] = useFavorite(song, state.annotations, (songId, change) =>
    dispatch({ type: "ANNOTATE", songId, change }),
  );

  const show = !pathname.startsWith("/reverb") && !!song;
  const loading = engine.isBuffering || engine.isStalled;

  if (!song) return null;

  const art = (
    <Link href="/reverb" className={cn("flex items-center gap-3 min-w-0", isMobile ? "flex-1" : "w-44 lg:w-64 shrink-0")}>
      <div className="relative size-10 min-[861px]:size-14 rounded-md shrink-0 overflow-hidden bg-muted">
        {song.coverArt && <FadeImage key={song.coverArt} src={reverbApi.coverArtUrl(song.coverArt, ART_PX)} alt="" />}
      </div>
      <div className="min-w-0">
        <p className="text-sm truncate">{song.title}</p>
        <p className="text-xs text-muted-foreground truncate">{song.artist} · {song.album}</p>
      </div>
    </Link>
  );

  const transport = (
    <div className="flex items-center gap-1 shrink-0">
      <button onClick={engine.previousTrack} className={BUTTON} aria-label="Previous track">
        <SkipBack className="size-4" />
      </button>
      <button
        onClick={isPlaying ? engine.pause : engine.resume}
        className={cn("size-10 shrink-0 rounded-full bg-foreground text-background flex items-center justify-center", loading && "animate-pulse")}
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isPlaying ? <Pause className="size-4 fill-current" /> : <Play className="size-4 ml-0.5 fill-current" />}
      </button>
      <button onClick={engine.nextTrack} className={BUTTON} aria-label="Next track">
        <SkipForward className="size-4" />
      </button>
    </div>
  );

  const seek = (
    <SeekBar
      inline
      className="flex-1 min-w-0 w-auto sm:w-auto"
      progress={engine.progress}
      duration={song.duration}
      buffered={engine.buffered}
      loading={loading}
      peaks={peaks}
      onSeek={engine.seek}
    />
  );

  const close = (
    <button onClick={end} className={cn(BUTTON, "text-muted-foreground max-[861px]:size-9")} aria-label="Stop and close player">
      <X className="size-4" />
    </button>
  );

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="relative shrink-0 border-t border-border bg-background"
          role="region"
          aria-label="Player"
        >
          {isMobile ? (
            <div className="px-3 pt-2 pb-1">
              <div className="flex items-center gap-1">
                {art}
                {transport}
                {close}
              </div>
              <div className="flex">{seek}</div>
            </div>
          ) : (
            <div className="flex items-center gap-4 h-22 px-6">
              {art}
              <button onClick={toggleStar} className={BUTTON} aria-label="Favorite" aria-pressed={starred}>
                <Heart className={cn("size-4", starred && "fill-foreground")} />
              </button>
              {transport}
              {seek}
              <div className="flex items-center shrink-0">
                <button onClick={() => setLyrics(!lyrics)} className={BUTTON} aria-label="Lyrics" aria-pressed={lyrics}>
                  <Captions className={cn("size-4", !lyrics && "text-muted-foreground")} />
                </button>
                <Link href="/reverb" className={BUTTON} aria-label="Open full player" title="Open full player">
                  <Maximize2 className="size-4 text-muted-foreground" />
                </Link>
                {close}
              </div>
              {lyrics && (
                <div className="absolute bottom-full right-6 mb-2 z-40 w-96 h-96 flex flex-col rounded-lg border border-border bg-popover">
                  <SyncedLyrics key={song.id} songId={song.id} position={engine.position} view="scroll" />
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
