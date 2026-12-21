"use client";

import { AnimatePresence, motion } from "motion/react";

interface BufferBarProps {
  /** Playhead position, 0–1. */
  progress: number;
  /** Downloaded amount, 0–1. */
  buffered: number;
  /** Waiting on the network: nothing to play yet, or playback ran dry. */
  loading: boolean;
  /** The next track is already loaded. Omit where there is no prebuffer. */
  nextReady?: boolean;
}

/** Played, buffered and loading in one hairline, so a slow link is visible before it bites. */
export function BufferBar({ progress, buffered, loading, nextReady }: BufferBarProps) {
  const pct = (v: number) => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(1)}%`;

  return (
    <div className="flex items-center gap-2 w-48" aria-hidden>
      <div className="relative h-px flex-1 overflow-hidden bg-foreground/10">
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
                className="h-full w-1/4 bg-foreground/60"
                animate={{ x: ["-100%", "400%"] }}
                transition={{ duration: 1.1, ease: "easeInOut", repeat: Infinity }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {nextReady !== undefined && (
        <motion.span
          className="size-1 rounded-full bg-foreground"
          animate={{ opacity: nextReady ? 0.6 : 0.12 }}
          title={nextReady ? "Next track ready" : "Next track loading"}
        />
      )}
    </div>
  );
}
