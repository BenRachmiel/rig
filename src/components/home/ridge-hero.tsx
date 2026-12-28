"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useSettingsStore } from "@/stores/settings-store";
import { drawRidge } from "./ridge";

/** Recorded rows passed per second. */
const DRIFT_PER_S = 0.25;
/** The most one frame moves on, so that a tab coming back carries on from where it was. */
const MAX_STEP_MS = 100;
/** Sharper than this cannot be told apart, and costs more to fill. */
const MAX_PIXEL_RATIO = 2;

/**
 * Draw the ridgeline, and move it at the screen's own rate while it can be seen, if asked for in
 * settings and the system does not ask for stillness. A hidden tab gets no animation frames.
 */
function useRidge() {
  const ref = useRef<HTMLCanvasElement>(null);
  const drift = useRef(0);
  const moving = useSettingsStore((s) => s.homeMotion);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const scale = () => Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    const draw = () => drawRidge(ctx, drift.current, scale());
    const size = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth * scale();
      canvas.height = canvas.clientHeight * scale();
      draw();
    });
    size.observe(canvas);
    if (!moving || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => size.disconnect();

    let frame: number | undefined;
    let last: number | undefined;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      drift.current += (DRIFT_PER_S * Math.min(now - (last ?? now), MAX_STEP_MS)) / 1000;
      last = now;
      draw();
    };
    const stop = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = last = undefined;
    };
    const sight = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) frame ??= requestAnimationFrame(step);
      else stop();
    });
    sight.observe(canvas);
    return () => {
      size.disconnect();
      sight.disconnect();
      stop();
    };
  }, [moving]);
  return ref;
}

/** A ridgeline, and the way into Reverb. */
export function RidgeHero() {
  const ref = useRidge();
  return (
    <div className="relative h-56 md:h-80">
      <canvas ref={ref} className="block size-full invert dark:invert-0" aria-hidden />
      {/* The front lines fade out */}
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
