import { cn } from "@/lib/utils";
import { BARS } from "@/lib/waveform";

/** Stands in while the real outline is being made. */
const PLACEHOLDER = Uint8Array.from({ length: BARS }, (_, i) => 90 + 60 * Math.sin(i / 3) * Math.sin(i / 11));
/** Silence still shows as a dot. */
const MIN_BAR = 8;

/** A track's outline as thin bars, the played part bright. Fills its parent. */
export function WaveformBars({ peaks, progress }: { peaks: Uint8Array | "pending"; progress: number }) {
  const bars = peaks === "pending" ? PLACEHOLDER : peaks;
  const d = Array.from(bars, (v, i) => {
    const h = Math.max(MIN_BAR, v) / 2;
    return `M${i + 0.5} ${128 - h}V${128 + h}`;
  }).join("");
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
