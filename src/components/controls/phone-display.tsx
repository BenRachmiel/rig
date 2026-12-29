import { useRef } from "react";
import type { MotionValue } from "motion/react";
import { SongContextMenu } from "@/components/library/song-menu";
import { usePlayback } from "@/contexts/playback-context";
import { useFullPlayer } from "@/hooks/use-full-player";
import { useGlide } from "@/hooks/use-glide";
import { formatTime } from "@/lib/utils";
import type { SongID3 } from "@/types/api";
import { PlayButton, SkipButton, useSongOn } from "./parts";
import { ScrubView, useScrub } from "./scrub";
import { SkipCover, useSkip } from "./skip-cover";
import { SongTrace } from "./song-trace";
import { useSongTouch } from "./use-song-touch";

const COVER_PX = 40;
/** The fade at the end of the names (`1.75rem`), clear of which they end. */
const FADE_PX = 28;

/** The song that is on, over the keys of the console. */
export function PhoneDisplay({ song, lift }: { song: SongID3; lift: MotionValue<number> }) {
  const engine = usePlayback();
  const { open } = useFullPlayer();
  const display = useRef<HTMLDivElement>(null);
  const { sideways: skip, row } = useSkip(song, COVER_PX);
  const { sideways: seek, scrub } = useScrub(song, display);
  const onCover = useSongTouch(skip, lift);
  const onWords = useSongTouch(seek, lift);
  const time = (seconds: number) => (engine.isBuffering ? "-:--" : formatTime(seconds));
  return (
    <div ref={display} data-thing className="relative flex h-14 items-center pr-1.5 animate-in fade-in duration-300">
      <SongContextMenu {...useSongOn(song)}>
        {/* All of it opens the player: the album and the artist are a tap further there, or in the menu */}
        <button
          onClick={open}
          aria-label={`Open full player: ${song.title} by ${song.artist}`}
          className="flex h-full min-w-0 flex-1 touch-pinch-zoom items-center rounded-[13px] text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <span {...onCover} className="flex h-full shrink-0 items-center pr-1.5 pl-2">
            <SkipCover song={song} row={row} className="size-10 rounded-[6px]" />
          </span>
          <span {...onWords} className="flex h-full min-w-0 flex-1 flex-col justify-center pr-2.5 pl-1.5">
            <Names key={song.id} song={song} />
            <span className="mt-0.5 flex h-4 items-center gap-2 font-mono text-[10.5px] text-muted-foreground tabular-nums">
              {time(engine.position)}
              <SongTrace song={song} className="min-w-0 flex-1 text-foreground" />
              {time(song.duration)}
            </span>
          </span>
        </button>
      </SongContextMenu>
      <PlayButton />
      <SkipButton />
      {scrub && <ScrubView song={song} scrub={scrub} />}
    </div>
  );
}

/** Longer than its line, it fades at the edge, and passes by once. */
function Names({ song }: { song: SongID3 }) {
  const glide = useGlide<HTMLSpanElement>({ once: true, tail: FADE_PX });
  return (
    <span ref={glide} className="block overflow-hidden animate-in fade-in duration-300 [mask-image:linear-gradient(to_right,black_calc(100%-1.75rem),transparent)]">
      <span className="flex w-max min-w-full items-baseline gap-2 pr-7 text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
        <span className="text-[15px] font-medium tracking-[-0.01em] text-foreground">{song.title}</span>
        {song.artist}
      </span>
    </span>
  );
}
