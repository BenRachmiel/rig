"use client";

import { AnimatePresence, motion } from "motion/react";

interface BufferBarProps {
  /** Playhead position, 0–1. */
  progress: number;
  /** Downloaded amount, 0–1. */
  buffered: number;
  /** Waiting on the network: nothing to play yet, or playback ran dry. */
  loading: boolean;
}

/** Played, buffered and loading in one thin line as wide as its parent, so a slow link is visible before it bites. */
export function BufferBar({ progress, buffered, loading }: BufferBarProps) {
  const pct = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%`;

  return (
    <div className="relative w-full" aria-hidden>
      <div className="relative h-0.5 overflow-hidden rounded-full bg-foreground/10 transition-[height] group-hover:h-1">
        <motion.div
          className="absolute inset-y-0 left-0 bg-foreground/25"
          animate={{ width: pct(buffered) }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        />
        <div className="absolute inset-y-0 left-0 bg-foreground/70" style={{ width: pct(progress) }} />
        <AnimatePresence>
          {loading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <motion.div
                className="h-full w-1/4 bg-foreground/60 motion-reduce:hidden"
                animate={{ x: ["-100%", "400%"] }}
                transition={{ duration: 1.1, ease: "easeInOut", repeat: Infinity }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
