import { useMemo } from "react";
import { cn } from "@/lib/utils";

const COUNT = 96;
/** Silence still shows as a dot. */
const MIN_BAR = 8;

/** Stands in while the real outline is being made. */
const placeholder = (count: number) => Uint8Array.from({ length: count }, (_, i) => 90 + 60 * Math.sin(i / 3) * Math.sin(i / 11));

/** In at most `count` bars, each the average of those it stands for. */
export function fewerBars(peaks: Uint8Array, count: number): Uint8Array {
  if (count >= peaks.length) return peaks;
  const from = (i: number) => Math.floor((i * peaks.length) / count);
  return Uint8Array.from({ length: count }, (_, i) => {
    const slice = peaks.subarray(from(i), from(i + 1));
    return slice.reduce((sum, v) => sum + v, 0) / slice.length;
  });
}

/** A track's outline as thin bars, the played part bright. Fills its parent; `bars` for one much wider or narrower than usual. */
export function WaveformBars({ peaks, bars: count = COUNT, progress }: { peaks: Uint8Array | "pending"; bars?: number; progress: number }) {
  const bars = useMemo(() => (peaks === "pending" ? placeholder(count) : fewerBars(peaks, count)), [peaks, count]);
  const d = useMemo(() => Array.from(bars, (v, i) => {
    const h = Math.max(MIN_BAR, v) / 2;
    return `M${i + 0.5} ${128 - h}V${128 + h}`;
  }).join(""), [bars]);
  const svg = (className: string, style?: React.CSSProperties) => (
    <svg
      viewBox={`0 0 ${bars.length} 256`}
      preserveAspectRatio="none"
      className={cn("absolute inset-0 size-full stroke-2", className)}
      style={style}
    >
      <path d={d} vectorEffect="non-scaling-stroke" stroke="currentColor" />
    </svg>
  );

  return (
    <div
      aria-hidden
      data-waveform={peaks === "pending" ? "pending" : "ready"}
      className={cn("relative size-full", peaks === "pending" && "animate-[pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none")}
    >
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-foreground/15" />
      {svg("text-foreground/25")}
      {peaks !== "pending" && svg("text-foreground", { clipPath: `inset(0 ${((1 - progress) * 100).toFixed(2)}% 0 0)` })}
    </div>
  );
}
