"use client";

import { useCallback, useRef, useState } from "react";
import { motion } from "motion/react";
import { BufferBar } from "./buffer-bar";
import { WaveformBars } from "./waveform-bars";
import { keepTouches } from "@/lib/keep-touches";
import { cn, formatTime } from "@/lib/utils";

interface SeekBarProps {
  /** Playhead position, 0–1. */
  progress: number;
  /** Track length in seconds. */
  duration: number;
  buffered: number;
  loading: boolean;
  nextReady?: boolean;
  /** The track's outline once it can be drawn; without one, or while loading, a plain line. */
  peaks?: Uint8Array | "pending";
  /** Times at the ends of the bar rather than under it. */
  inline?: boolean;
  /** The line is the edge between two areas: bars at an even distance, and a time only where the pointer is. */
  edge?: boolean;
  className?: string;
  onSeek: (time: number) => void;
}

/** From one bar of an edge to the next. */
const EDGE_PITCH_PX = 6;

/** A waveform or line with an invisible slider over it. A drag moves the audio when let go. */
export function SeekBar({ progress, duration, buffered, loading, nextReady, peaks, inline, edge, className, onSeek }: SeekBarProps) {
  /** Where a drag has got to, or null when none is under way. */
  const [dragged, setDragged] = useState<number | null>(null);
  /** Where a mouse is over the edge, 0–1. */
  const [over, setOver] = useState<number | null>(null);
  /** As many as the width of an edge asks for. */
  const [bars, setBars] = useState<number>();
  const box = useCallback((el: HTMLDivElement | null) => {
    const stopKeeping = keepTouches(el);
    if (!edge || !el) return stopKeeping;
    const size = new ResizeObserver(() => setBars(Math.round(el.clientWidth / EDGE_PITCH_PX) || undefined));
    size.observe(el);
    return () => {
      stopKeeping();
      size.disconnect();
    };
  }, [edge]);
  const holdRef = useRef<{ time: number | null } | null>(null);
  const time = dragged ?? progress * duration;

  const hold = (e: React.PointerEvent<HTMLInputElement>) => {
    const slider = e.currentTarget;
    const held: { time: number | null } = { time: null };
    holdRef.current = held;
    const listeners = new AbortController();
    const release = (up: PointerEvent) => {
      listeners.abort();
      holdRef.current = null;
      setDragged(null);
      slider.blur(); // or the arrow keys would go on moving it instead of changing track
      if (up.type === "pointerup" && held.time !== null) onSeek(held.time);
    };
    // On the window: the pointer may well be let go outside the slider
    window.addEventListener("pointerup", release, listeners);
    window.addEventListener("pointercancel", release, listeners);
  };

  const change = (to: number) => {
    if (!holdRef.current) return onSeek(to); // the keyboard
    holdRef.current.time = to;
    setDragged(to);
  };

  const played = duration > 0 ? time / duration : 0;
  const pointed = dragged !== null ? played : over;
  const clock = "font-mono text-xs tabular-nums text-muted-foreground";

  return (
    <div className={cn("max-w-full", inline ? "flex items-center gap-3" : "flex flex-col gap-1", className)}>
      {inline && <span className={clock}>{formatTime(time)}</span>}
      <div ref={box} className={cn("group relative flex items-center rounded ring-ring/50 has-focus-visible:ring-3", inline ? "flex-1 h-8" : edge ? "h-8 w-full" : "w-full h-10")}>
        {peaks && !loading ? (
          <WaveformBars peaks={peaks} progress={played} bars={edge ? bars : undefined} />
        ) : (
          <BufferBar progress={played} buffered={buffered} loading={loading} />
        )}
        <input
          type="range"
          min={0}
          max={Math.floor(duration)}
          value={Math.floor(time)}
          onPointerDown={hold}
          onPointerMove={(e) => {
            if (!edge || e.pointerType !== "mouse") return;
            const { left, width } = e.currentTarget.getBoundingClientRect();
            setOver(Math.min(1, Math.max(0, (e.clientX - left) / width)));
          }}
          onPointerLeave={() => setOver(null)}
          onChange={(e) => change(Number(e.target.value))}
          aria-label="Seek"
          aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
          className={cn("absolute inset-x-0 top-1/2 -translate-y-1/2 w-full opacity-0 cursor-pointer touch-none", edge ? "h-8 pointer-coarse:h-11" : "h-11")}
        />
        {edge && pointed !== null && (
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-full -translate-x-1/2 rounded-[5px] bg-foreground px-[7px] font-mono text-xs leading-5 font-medium tabular-nums text-background"
            style={{ left: `${pointed * 100}%` }}
          >
            {formatTime(pointed * duration)}
          </span>
        )}
        {nextReady !== undefined && (
          <motion.span
            className="absolute left-full top-1/2 -translate-y-1/2 ml-1.5 size-1 rounded-full bg-foreground"
            animate={{ opacity: nextReady ? 0.6 : 0.12 }}
            title={nextReady ? "Next track ready" : "Next track loading"}
          />
        )}
      </div>
      {inline ? (
        <span className={clock}>{formatTime(duration)}</span>
      ) : !edge && (
        <div className={cn("flex justify-between", clock)}>
          <span>{formatTime(time)}</span>
          <span>-{formatTime(duration - time)}</span>
        </div>
      )}
    </div>
  );
}
