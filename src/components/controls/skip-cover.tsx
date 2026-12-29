import { flushSync } from "react-dom";
import { animate, motion, useMotionValue, type MotionValue } from "motion/react";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { RESTART_AFTER_S } from "@/hooks/use-audio-engine";
import { cn } from "@/lib/utils";
import type { SongID3 } from "@/types/api";
import { SongCover } from "./parts";
import type { Sideways } from "./use-song-touch";

/** How far to drag before letting go skips. */
const SKIP_PX = 28;
/** Between a cover and the next. */
const GAP_PX = 6;
/** With nothing to follow, the cover gives only a little. */
const STIFF = 0.2;

/** Skipping by dragging a cover of `size` sideways: it is carried along, and the one that follows comes in behind it. */
export function useSkip(song: SongID3, size: number) {
  const engine = usePlayback();
  const { queue, albumTrackIndex: at, repeat } = useReverbSession().state;
  const x = useMotionValue(0);
  const next = queue[at + 1]?.song ?? (repeat === "off" ? undefined : queue[0]?.song);
  // As the button does: first back to its own start
  const previous = at > 0 && engine.position <= RESTART_AFTER_S ? queue[at - 1]?.song : song;
  const step = size + GAP_PX;
  const sideways: Sideways = {
    move: ({ deltaX }) => {
      const follows = deltaX < 0 ? next : previous;
      x.set(Math.max(-step, Math.min(step, follows ? deltaX : deltaX * STIFF)));
    },
    end: ({ deltaX }) => {
      const follows = deltaX < 0 ? next : previous;
      const skips = !!follows && Math.abs(deltaX) >= SKIP_PX;
      animate(x, skips ? Math.sign(deltaX) * step : 0, {
        duration: 0.18,
        onComplete: () => {
          if (!skips) return;
          // Drawn at once, so that the cover that came in is the song's own by the time the row is put back
          flushSync(() => { void (deltaX < 0 ? engine.nextTrack() : engine.previousTrack()); });
          x.set(0);
        },
      });
    },
    cancel: () => { animate(x, 0, { duration: 0.18 }); },
  };
  return { sideways, row: { x, next, previous } };
}

/** The song's cover, between those of its neighbours. */
export function SkipCover({ song, row: { x, next, previous }, className }: {
  song: SongID3;
  row: { x: MotionValue<number>; next?: SongID3; previous?: SongID3 };
  className: string;
}) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-foreground/15", className)}>
      <motion.span style={{ x }} className="absolute inset-0">
        {[previous, song, next].map((s, i) => s && (
          <span key={i} className="absolute inset-y-0 w-full overflow-hidden rounded-[inherit] bg-muted" style={{ left: `calc(${i - 1} * (100% + ${GAP_PX}px))` }}>
            <SongCover song={s} />
          </span>
        ))}
      </motion.span>
    </span>
  );
}
