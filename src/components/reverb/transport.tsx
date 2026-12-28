import { Pause, Play, SkipBack, SkipForward } from "lucide-react";

interface TransportProps {
  isPlaying: boolean;
  /** Nothing to hear yet. */
  loading?: boolean;
  /** What previous and next move between. */
  unit: "clip" | "track";
  onPauseToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  canGoBack?: boolean;
}

const SKIP_BUTTON =
  "size-11 rounded-full flex items-center justify-center opacity-80 hover:opacity-100 disabled:opacity-25 transition-opacity";

/** Previous, play/pause, next. */
export function Transport({ isPlaying, loading, unit, onPauseToggle, onPrevious, onNext, canGoBack = true }: TransportProps) {
  const Icon = isPlaying ? Pause : Play;
  return (
    <div className="flex items-center gap-5">
      <button onClick={onPrevious} disabled={!canGoBack} className={SKIP_BUTTON} aria-label={`Previous ${unit}`} title={`Previous ${unit}`}>
        <SkipBack className="size-5" />
      </button>
      <button
        onClick={onPauseToggle}
        aria-label={isPlaying ? "Pause" : "Play"}
        className={`size-14 rounded-full bg-foreground text-background flex items-center justify-center${loading ? " animate-pulse" : ""}`}
        // Audio-reactive halo, driven by useAudioReactivity
        style={{ boxShadow: "0 0 0 calc(var(--rv-peak) * 8px) oklch(var(--rv-fg-oklch) / 0.15)" }}
      >
        <Icon className={`size-5 fill-current${isPlaying ? "" : " ml-0.5"}`} />
      </button>
      <button onClick={onNext} className={SKIP_BUTTON} aria-label={`Next ${unit}`} title={`Next ${unit}`}>
        <SkipForward className="size-5" />
      </button>
    </div>
  );
}
