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
  /** Either side of the buttons. */
  before?: React.ReactNode;
  after?: React.ReactNode;
}

const SKIP_BUTTON =
  "size-11 rounded-full flex items-center justify-center opacity-80 hover:opacity-100 disabled:opacity-25 transition-opacity";

/** Previous, play/pause, next. */
export function Transport({ isPlaying, loading, unit, onPauseToggle, onPrevious, onNext, canGoBack = true, before, after }: TransportProps) {
  const Icon = isPlaying ? Pause : Play;
  return (
    <div className="flex items-center gap-3 sm:gap-5">
      {before}
      <button onClick={onPrevious} disabled={!canGoBack} className={SKIP_BUTTON} aria-label={`Previous ${unit}`} title={`Previous ${unit}`}>
        <SkipBack className="size-5" />
      </button>
      <button
        onClick={onPauseToggle}
        aria-label={isPlaying ? "Pause" : "Play"}
        className={`size-14 rounded-full flex items-center justify-center focus-visible:outline-2 focus-visible:outline-ring${loading ? " animate-pulse" : ""}`}
      >
        <Icon className={`size-7 fill-current${isPlaying ? "" : " ml-0.5"}`} />
      </button>
      <button onClick={onNext} className={SKIP_BUTTON} aria-label={`Next ${unit}`} title={`Next ${unit}`}>
        <SkipForward className="size-5" />
      </button>
      {after}
    </div>
  );
}
