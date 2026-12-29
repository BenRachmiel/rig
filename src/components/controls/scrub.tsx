import { useRef, useState } from "react";
import type { SwipeEventData } from "react-swipeable";
import { SeekLine } from "@/components/reverb/seek-bar";
import { BorderLabel } from "@/components/ui/border-label";
import { usePlayback } from "@/contexts/playback-context";
import { useWaveform } from "@/hooks/use-waveform";
import { formatTime } from "@/lib/utils";
import type { SongID3 } from "@/types/api";
import type { Sideways } from "./use-song-touch";

/** Sliding this far up gives a scrub up, back down takes it on again. */
const CANCEL_PX = 56;
/** The time above the finger stays this far from the edges. */
const EDGE_PX = 44;

interface Scrub {
  /** Where the song was, in seconds, and where it is being dragged to: null while given up. */
  from: number;
  to: number | null;
  /** The finger, from the left of the display. */
  x: number;
}

/** Seeking by dragging the song's name: from where it is, the display's width being the whole song. */
export function useScrub(song: SongID3, display: React.RefObject<HTMLElement | null>) {
  const engine = usePlayback();
  const [scrub, setScrub] = useState<Scrub | null>(null);
  const start = useRef<{ id: string; time: number; deltaX: number } | null>(null);
  const read = ({ deltaX, deltaY, initial }: SwipeEventData): Scrub => {
    const box = display.current!.getBoundingClientRect();
    // The next song can come on under the finger
    if (start.current?.id !== song.id) start.current = { id: song.id, time: engine.position, deltaX };
    const { time: from, deltaX: offset } = start.current;
    const to = from + ((deltaX - offset) / box.width) * song.duration;
    return {
      from,
      to: deltaY < -CANCEL_PX ? null : Math.max(0, Math.min(song.duration, to)),
      x: Math.max(EDGE_PX, Math.min(box.width - EDGE_PX, initial[0] + deltaX - box.left)),
    };
  };
  const cancel = () => {
    start.current = null;
    setScrub(null);
  };
  const sideways: Sideways = {
    // Until it is loaded there is nowhere to go
    move: (e) => { if (!engine.isBuffering && song.duration) setScrub(read(e)); },
    end: (e) => {
      const to = start.current && read(e).to;
      cancel();
      if (to !== null) engine.seek(to);
    },
    cancel,
  };
  return { scrub, sideways };
}

/** The waveform over the whole display while the song is scrubbed. */
export function ScrubView({ song, scrub: { from, to, x } }: { song: SongID3; scrub: Scrub }) {
  const { peaks, buffered } = useWaveform(song, usePlayback().buffered);
  const time = to ?? from;
  const moved = Math.round(time) - Math.round(from);
  return (
    <div data-scrub className="pointer-events-none absolute inset-0 z-10 flex items-center rounded-t-[13px] bg-popover px-[15px]">
      <BorderLabel className="bg-popover">Seek</BorderLabel>
      <BorderLabel className="left-auto right-3.5 bg-popover text-muted-foreground">{to === null ? "Let go to cancel" : "Slide up to cancel"}</BorderLabel>
      <span className="h-9 w-full"><SeekLine peaks={peaks} progress={time / song.duration} buffered={buffered} loading={false} /></span>
      <span className="absolute -top-10 left-0" style={{ transform: `translateX(${x}px)` }}>
        <span className="block -translate-x-1/2 rounded-[5px] bg-foreground px-[7px] font-mono text-xs leading-5 font-medium whitespace-nowrap text-background tabular-nums">
          {formatTime(time)} <span className="opacity-55">{moved < 0 ? "-" : "+"}{formatTime(Math.abs(moved))}</span>
        </span>
      </span>
    </div>
  );
}
