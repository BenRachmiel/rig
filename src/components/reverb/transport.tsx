import { SkipBack, SkipForward } from "lucide-react";
import { PlayButton } from "@/components/controls/parts";

interface TransportProps {
  /** What previous and next move between. */
  unit: "clip" | "track";
  onPrevious: () => void;
  onNext: () => void;
  canGoBack?: boolean;
  /** Either side of the buttons. */
  before?: React.ReactNode;
  after?: React.ReactNode;
}

const SKIP_BUTTON = "size-14 rounded-full flex items-center justify-center hover:bg-accent disabled:opacity-25 transition-colors";

/** Previous, play/pause, next, across the width there is. */
export function Transport({ unit, onPrevious, onNext, canGoBack = true, before, after }: TransportProps) {
  return (
    <div className="flex w-full items-center justify-between">
      {before && <span className="contents [&_svg]:size-5">{before}</span>}
      <button onClick={onPrevious} disabled={!canGoBack} className={SKIP_BUTTON} aria-label={`Previous ${unit}`} title={`Previous ${unit}`}>
        <SkipBack className="size-6.5" strokeWidth={1.75} />
      </button>
      <PlayButton large />
      <button onClick={onNext} className={SKIP_BUTTON} aria-label={`Next ${unit}`} title={`Next ${unit}`}>
        <SkipForward className="size-6.5" strokeWidth={1.75} />
      </button>
      {after && <span className="contents [&_svg]:size-5">{after}</span>}
    </div>
  );
}
