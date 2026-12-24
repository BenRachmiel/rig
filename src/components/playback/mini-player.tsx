"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Play, Pause, SkipForward, X } from "lucide-react";
import { usePlaybackStore } from "@/stores/playback-store";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useMediaQuery } from "@/hooks/use-media-query";
import { FadeImage } from "@/components/ui/fade-image";
import { reverbApi } from "@/lib/reverb-api";

const ART_PX = 96;

export function MiniPlayer() {
  const pathname = usePathname();
  const { end } = useReverbSession();
  const isMobile = useMediaQuery("(max-width: 860px)");
  const track = usePlaybackStore((s) => s.track);
  const isPlaying = usePlaybackStore((s) => s.isPlaying);
  const progress = usePlaybackStore((s) => s.progress);

  const show = !pathname.startsWith("/reverb") && !!track;

  const handlePlayPause = () => {
    const { controls } = usePlaybackStore.getState();
    if (isPlaying) controls.pause();
    else controls.resume();
  };

  return (
    <AnimatePresence>
      {show && track && (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className={
        isMobile
          ? "fixed bottom-14 left-0 right-0 z-35 border-t border-border bg-card"
          : "fixed bottom-6 right-6 z-35 w-80 rounded-lg border border-border bg-card shadow-2xl"
      }
    >
      <div className="h-0.5 bg-foreground/10">
        <div
          className="h-full bg-foreground/40 transition-[width] duration-300 ease-linear"
          style={{ width: `${(progress * 100).toFixed(1)}%` }}
        />
      </div>

      <div className="flex items-center gap-3 p-3">
        <Link href="/reverb" className="flex items-center gap-3 flex-1 min-w-0">
          <div className="relative size-10 rounded shrink-0 overflow-hidden bg-muted">
            {track.coverArt && <FadeImage key={track.coverArt} src={reverbApi.coverArtUrl(track.coverArt, ART_PX)} alt="" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm truncate">{track.title}</p>
            <p className="text-xs text-muted-foreground truncate">{track.artist}</p>
          </div>
        </Link>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handlePlayPause}
            className="size-11 rounded-full flex items-center justify-center hover:bg-accent transition-colors"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
          </button>
          <button
            onClick={() => usePlaybackStore.getState().controls.next()}
            className="size-11 rounded-full flex items-center justify-center hover:bg-accent transition-colors"
            aria-label="Next track"
          >
            <SkipForward className="size-4" />
          </button>
          <button
            onClick={end}
            className="size-11 rounded-full flex items-center justify-center hover:bg-accent transition-colors opacity-50"
            aria-label="Stop and close player"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    </motion.div>
      )}
    </AnimatePresence>
  );
}
