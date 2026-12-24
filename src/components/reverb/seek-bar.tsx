"use client";

import { useRef, useState } from "react";
import { BufferBar } from "./buffer-bar";
import { keepTouches } from "@/lib/keep-touches";
import { formatTime } from "@/lib/utils";

interface SeekBarProps {
  /** Playhead position, 0–1. */
  progress: number;
  /** Track length in seconds. */
  duration: number;
  buffered: number;
  loading: boolean;
  nextReady?: boolean;
  onSeek: (time: number) => void;
}

/** The buffer bar with an invisible slider over it. A drag moves the audio when let go. */
export function SeekBar({ progress, duration, buffered, loading, nextReady, onSeek }: SeekBarProps) {
  /** Where a drag has got to, or null when none is under way. */
  const [dragged, setDragged] = useState<number | null>(null);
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

  return (
    <div className="flex flex-col items-center gap-2 w-64 sm:w-80 max-w-full">
      <span className="text-xs tabular-nums tracking-wider opacity-55">
        {formatTime(time)} / {formatTime(duration)}
      </span>
      <div ref={keepTouches} className="group relative w-full rounded-full ring-ring/50 has-focus-visible:ring-3">
        <BufferBar progress={duration > 0 ? time / duration : 0} buffered={buffered} loading={loading} nextReady={nextReady} />
        <input
          type="range"
          min={0}
          max={Math.floor(duration)}
          value={Math.floor(time)}
          onPointerDown={hold}
          onChange={(e) => change(Number(e.target.value))}
          aria-label="Seek"
          aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
          className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-11 w-full opacity-0 cursor-pointer touch-none"
        />
      </div>
    </div>
  );
}
