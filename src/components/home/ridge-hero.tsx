"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { RIDGE_HEIGHT, RIDGE_ROWS, RIDGE_WIDTH, ridgePath } from "./ridge";

/** Recorded rows passed per second. */
const DRIFT_PER_S = 0.25;
/** Slow movement needs no more than this. */
const FRAME_MS = 100;

const ROWS = Array.from({ length: RIDGE_ROWS }, (_, i) => i);

/** Move the lines while they can be seen, unless the system asks for stillness. */
function useDrift() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let onScreen = false;
    let drift = 0;
    const step = () => {
      drift += (DRIFT_PER_S * FRAME_MS) / 1000;
      Array.from(svg.children).forEach((path, row) => path.setAttribute("d", ridgePath(row, drift)));
    };
    const update = () => {
      const run = onScreen && !document.hidden;
      if (run) timer ??= setInterval(step, FRAME_MS);
      else {
        clearInterval(timer);
        timer = undefined;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      update();
    });
    observer.observe(svg);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      clearInterval(timer);
    };
  }, []);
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
      {/* The front lines fade out. A gradient on top: a mask would be applied again at every frame */}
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
