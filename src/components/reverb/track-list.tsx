import { memo, useEffect, useRef } from "react";
import { keepTouches } from "@/lib/keep-touches";
import { formatTime } from "@/lib/utils";
import type { SongID3 } from "@/types/api";

interface TrackListProps {
  songs: SongID3[];
  current: number;
  onSelect: (index: number) => void;
}

/** Memoized: the playback position above it changes many times a second. */
export const TrackList = memo(function TrackList({ songs, current, onSelect }: TrackListProps) {
  const box = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const row = box.current?.children[current];
    if (!box.current || !(row instanceof HTMLElement)) return;
    box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2 + row.clientHeight / 2;
  }, [current]);

  return (
    <ol
      ref={(el) => { box.current = el; return keepTouches(el); }}
      className="relative w-full flex-1 min-h-0 overflow-y-auto overscroll-contain"
    >
      {songs.map((song, i) => (
        <li key={song.id}>
          <button
            onClick={() => onSelect(i)}
            aria-current={i === current}
            className={`flex w-full items-center gap-3 rounded-md px-3 min-h-11 text-left text-sm transition-colors hover:bg-foreground/5 ${
              i === current ? "text-foreground" : "text-foreground/60"
            }`}
          >
            <span className="w-5 text-right font-mono text-xs tabular-nums opacity-60">{i + 1}</span>
            <span className={`flex-1 truncate${i === current ? " font-medium" : ""}`}>{song.title}</span>
            <span className="font-mono text-xs tabular-nums opacity-60">{formatTime(song.duration)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
});
