"use client";

import { ListMusic, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { SongList } from "@/components/playback/song-list";
import { SeekBar } from "@/components/reverb/seek-bar";
import { RepeatButton, ShuffleButton } from "@/components/reverb/queue-modes";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";
import { FadeImage } from "@/components/ui/fade-image";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useWaveform } from "@/hooks/use-waveform";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import type { SongID3 } from "@/types/api";

const ART_PX = 128;
export const BUTTON = "size-11 shrink-0 rounded-full flex items-center justify-center hover:bg-accent transition-colors";

/** A place or a mode in a row of them, whose lit one has a mark on the edge under it. Goes in a link or a button as high as the row. */
export function RowWord({ on, className, children }: { on: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "relative flex h-full items-center font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-colors",
        // Short of the space after the last letter
        on
          ? "text-foreground after:absolute after:left-0 after:right-[0.08em] after:bottom-0 after:h-0.5 after:bg-foreground"
          : "text-muted-foreground group-hover:text-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Fills its parent. */
export function SongCover({ song }: { song: Pick<SongID3, "coverArt"> }) {
  return (
    <>
      <CoverPlaceholder />
      {song.coverArt && <FadeImage key={song.coverArt} src={reverbApi.coverArtUrl(song.coverArt, ART_PX)} alt="" />}
    </>
  );
}

/** What the menu of the song that is on is given. */
export function useSongOn(song: SongID3) {
  const { wantsPlay, pause, resume } = usePlayback();
  return { songs: async () => [song], title: song.title, playing: wantsPlay, play: wantsPlay ? pause : resume };
}

/** The one filled control. `bare` where even that is too much, `large` in the full player. */
export function PlayButton({ bare, large }: { bare?: boolean; large?: boolean }) {
  const engine = usePlayback();
  // Not `isPlaying`: a track on its way can already be paused, with the old one still sounding
  const { wantsPlay } = engine;
  const loading = engine.isBuffering || engine.isStalled;
  return (
    <button
      onClick={wantsPlay ? engine.pause : engine.resume}
      className={cn("flex shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:outline-ring", large ? "size-16 rounded-2xl" : "size-11 rounded-lg")}
      aria-label={wantsPlay ? "Pause" : "Play"}
    >
      <span
        className={cn(
          "flex items-center justify-center transition-opacity",
          large ? "size-16 rounded-2xl [&_svg]:size-7" : "size-10 rounded-lg",
          !bare && "bg-foreground text-background",
          loading && "opacity-45",
        )}
      >
        {wantsPlay ? <Pause className="size-4.5 fill-current" /> : <Play className="size-4.5 ml-0.5 fill-current" />}
      </span>
    </button>
  );
}

export function SkipButton({ back }: { back?: boolean }) {
  const engine = usePlayback();
  const Icon = back ? SkipBack : SkipForward;
  return (
    <button onClick={back ? engine.previousTrack : engine.nextTrack} className={BUTTON} aria-label={back ? "Previous track" : "Next track"}>
      <Icon className="size-5 stroke-[1.75]" />
    </button>
  );
}

/** The waveform of the song that is on, to seek with. `edge` as the seek bar has it. */
export function SongSeek({ song, edge }: { song: SongID3; edge?: boolean }) {
  const engine = usePlayback();
  const { buffered, peaks } = useWaveform(song, engine.buffered);
  return (
    <SeekBar
      inline={!edge}
      edge={edge}
      className="flex-1 min-w-0"
      progress={engine.progress}
      duration={song.duration}
      buffered={buffered}
      loading={engine.isBuffering || engine.isStalled}
      peaks={peaks}
      onSeek={engine.seek}
    />
  );
}

export function QueueButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn(BUTTON, "max-[861px]:size-9 pointer-coarse:size-11")} aria-label="Queue" aria-expanded={open}>
      <ListMusic className={cn("size-4", !open && "text-muted-foreground")} />
    </button>
  );
}

export function QueueModes() {
  return <><ShuffleButton /><RepeatButton /></>;
}

/** In a row of a list, before the title. */
export const thumb = (song: Pick<SongID3, "coverArt">) => (
  <span className="relative size-[30px] shrink-0 overflow-hidden rounded-[4px] bg-muted"><SongCover song={song} /></span>
);

export function QueueList({ covers }: { covers?: boolean }) {
  const engine = usePlayback();
  const { state, unqueue, move } = useReverbSession();
  return (
    <SongList
      queue
      shuffled={state.unshuffled !== null}
      name="the queue"
      items={state.queue}
      current={state.albumTrackIndex}
      onSelect={engine.playAlbumTrack}
      onRemove={unqueue}
      onMove={move}
      art={covers ? thumb : undefined}
    />
  );
}
