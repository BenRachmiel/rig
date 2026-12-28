"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useSettingsStore } from "@/stores/settings-store";
import { RIDGE_HEIGHT, RIDGE_ROWS, RIDGE_WIDTH, ridgePath } from "./ridge";

/** Recorded rows passed per second. */
const DRIFT_PER_S = 0.25;
/** Enough to look continuous, at half the work of following the screen. */
const FRAME_MS = 1000 / 30;
/** The most one frame moves on, so that a tab coming back carries on from where it was. */
const MAX_STEP_MS = 100;

const ROWS = Array.from({ length: RIDGE_ROWS }, (_, i) => i);

/**
 * Move the lines while they can be seen, if asked for in settings and the system does not ask for
 * stillness. A hidden tab gets no animation frames, so it costs nothing either.
 */
function useDrift() {
  const ref = useRef<SVGSVGElement>(null);
  const drift = useRef(0);
  const moving = useSettingsStore((s) => s.homeMotion);
  useEffect(() => {
    const svg = ref.current;
    if (!svg || !moving || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame: number | undefined;
    let last: number | undefined;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      last ??= now;
      // A millisecond early counts, or screen timing would drop every other frame
      if (now - last < FRAME_MS - 1) return;
      drift.current += (DRIFT_PER_S * Math.min(now - last, MAX_STEP_MS)) / 1000;
      last = now;
      Array.from(svg.children).forEach((path, row) => path.setAttribute("d", ridgePath(row, drift.current)));
    };
    const stop = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = last = undefined;
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) frame ??= requestAnimationFrame(step);
      else stop();
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [moving]);
  return ref;
}

/** A ridgeline, and the way into Reverb. */
export function RidgeHero() {
  const ref = useDrift();
  return (
    <div className="relative h-56 md:h-80">
      <svg
        ref={ref}
        viewBox={`0 0 ${RIDGE_WIDTH} ${RIDGE_HEIGHT}`}
        preserveAspectRatio="none"
        className="size-full text-foreground"
        aria-hidden
      >
        {ROWS.map((row) => (
          // Filled with the page colour, so that a line hides what is behind it
          <path
            key={row}
            d={ridgePath(row, 0)}
            className="fill-background"
            stroke="currentColor"
            strokeOpacity={0.14 + 0.6 * (row / RIDGE_ROWS) ** 1.2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {/* The front lines fade out. A gradient on top: a mask would be applied again at every frame of motion */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%] bg-gradient-to-t from-background to-transparent" />
      <Link
        href="/reverb"
        aria-label="Open Reverb"
        title="Open Reverb"
        className="absolute bottom-0 right-0 size-14 rounded-full border border-foreground/30 bg-background flex items-center justify-center hover:border-foreground/70 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Play className="size-5 ml-0.5 fill-current" />
      </Link>
    </div>
  );
}
