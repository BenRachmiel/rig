"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useNetStore } from "@/stores/net-store";

/** Requests faster than this never show the bar, so quick pages don't flicker. */
const SHOW_AFTER_MS = 400;

/** A thin sweeping line at the top of the screen while requests are in flight. */
export function NetBar() {
  const busy = useNetStore((s) => s.pending > 0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVisible(busy), busy ? SHOW_AFTER_MS : 0);
    return () => clearTimeout(t);
  }, [busy]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed top-0 left-0 right-0 z-50 h-px overflow-hidden pointer-events-none"
          role="progressbar"
          aria-label="Loading"
        >
          <motion.div
            className="h-full w-1/3 bg-foreground/60"
            animate={{ x: ["-100%", "300%"] }}
            transition={{ duration: 1.2, ease: "easeInOut", repeat: Infinity }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
