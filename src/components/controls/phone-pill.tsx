import { useEffect, useState } from "react";
import { motion, useReducedMotion, type MotionValue } from "motion/react";
import { SongContextMenu } from "@/components/library/song-menu";
import { usePlayback } from "@/contexts/playback-context";
import { useFullPlayer } from "@/hooks/use-full-player";
import { cn, formatTime } from "@/lib/utils";
import type { SongID3 } from "@/types/api";
import { PlayButton, useSongOn } from "./parts";
import { SkipCover, useSkip } from "./skip-cover";
import { SongTrace } from "./song-trace";
import { useSongTouch } from "./use-song-touch";

const NAMED_MS = 3000;
const COVER_PX = 36;

/** Whether the song came on just now. */
function useJustOn(id: string) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(true);
    const timer = setTimeout(() => setOn(false), NAMED_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return on;
}

/** The least there is of the player, while the page is scrolled down. It widens to name a song that comes on. */
export function PhonePill({ song, lift, className }: { song: SongID3; lift: MotionValue<number>; className: string }) {
  const engine = usePlayback();
  const { open } = useFullPlayer();
  const { sideways, row } = useSkip(song, COVER_PX);
  const touch = useSongTouch(sideways, lift);
  const named = useJustOn(song.id);
  const reduce = useReducedMotion();
  const still = reduce ? false : "position";
  return (
    <motion.div
      data-thing
      layout={!reduce}
      layoutDependency={named}
      transition={{ duration: 0.3, ease: "easeOut" }}
      style={{ borderRadius: 12 }}
      className={cn("flex h-12 max-w-full items-center pr-0.5", className)}
    >
      <SongContextMenu {...useSongOn(song)}>
        <button onClick={open} aria-label={`Open full player: ${song.title} by ${song.artist}`} className="h-full min-w-0 touch-pinch-zoom rounded-[11px] focus-visible:outline-2 focus-visible:outline-ring">
          <span {...touch} className="flex h-full min-w-0 items-center pl-1.5 text-left">
            <motion.span layout={still} layoutDependency={named}><SkipCover song={song} row={row} className="size-9 rounded-[5px]" /></motion.span>
            {named && (
              // Once there is room for it
              <motion.span
                key={song.id}
                layout={still}
                layoutDependency={named}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.15, delay: 0.15 } }}
                className="mr-1.5 ml-2.5 min-w-0 truncate text-[13px] text-muted-foreground"
              >
                <span className="mr-2 text-sm font-medium text-foreground">{song.title}</span>
                {song.artist}
              </motion.span>
            )}
            <motion.span layout={still} layoutDependency={named} className="ml-2.5 flex shrink-0 items-center gap-2 font-mono text-[10.5px] text-muted-foreground tabular-nums">
              <SongTrace song={song} className={cn("text-foreground", named ? "w-10" : "w-16")} />
              {engine.isBuffering ? "-:--" : formatTime(engine.position)}
            </motion.span>
          </span>
        </button>
      </SongContextMenu>
      <motion.span layout={still} layoutDependency={named} className="shrink-0"><PlayButton bare /></motion.span>
    </motion.div>
  );
}
