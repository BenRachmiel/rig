import { SeekLine } from "@/components/reverb/seek-bar";
import { usePlayback } from "@/contexts/playback-context";
import { useWaveform } from "@/hooks/use-waveform";
import { cn } from "@/lib/utils";
import type { SongID3 } from "@/types/api";

/** From one bar to the next: closer, they run together. */
const PITCH_PX = 4;

/** How far the song is, on its outline in as many bars as there is room for. Only to look at. */
export function SongTrace({ song, className }: { song: SongID3; className?: string }) {
  const engine = usePlayback();
  const { peaks, buffered } = useWaveform(song, engine.buffered);
  return (
    <span className={cn("flex h-4 items-center", className)}>
      <SeekLine peaks={peaks} pitch={PITCH_PX} progress={engine.progress} buffered={buffered} loading={engine.isBuffering || engine.isStalled} />
    </span>
  );
}
