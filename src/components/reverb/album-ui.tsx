"use client";

import Link from "next/link";
import { useRef, useEffect, useCallback, useState } from "react";
import { animate, type MotionValue } from "motion/react";
import { AudioLines, Captions, ChevronDown, ChevronsLeft, ChevronsRight, Heart, Undo2, X } from "lucide-react";
import { useSwipeable, type SwipeEventData } from "react-swipeable";
import type { QueueItem } from "@/app/reverb/reducer";
import { QueueList, RowWord, SongCover } from "@/components/controls/parts";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { DESKTOP_QUERY, PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useRating } from "@/hooks/use-rating";
import { useWaveform } from "@/hooks/use-waveform";
import { songLinks } from "@/lib/album-path";
import { menuOpen } from "@/lib/menu-open";
import { isPageShortcut } from "@/lib/shortcut";
import { cn } from "@/lib/utils";
import { LYRICS_VIEWS, useSettingsStore } from "@/stores/settings-store";
import { Immersive } from "./immersive";
import { RepeatButton, ShuffleButton } from "./queue-modes";
import { SeekBar } from "./seek-bar";
import { ReverbStage, useNextView, ViewToggle } from "./stage";
import { StarRating } from "./star-rating";
import { SyncedLyrics, useLyricsView } from "./synced-lyrics";
import { Transport } from "./transport";

interface AlbumUIProps {
  queue: QueueItem[];
  currentTrackIndex: number;
  immersive: boolean;
  onImmersive: (immersive: boolean) => void;
  /** How far down the player is, for a finger that pulls it. */
  pulled: MotionValue<string | number>;
  onClose: () => void;
  /** Leave the queue for clips. */
  onAbandon: () => void;
}

type Panel = "lyrics" | "queue";

/** No room for a column of everything: a phone, either way up. */
const COMPACT_QUERY = `${PHONE_QUERY}, (max-height: 500px)`;
/** Pulled down this far, or flicked at this speed (px a ms), it goes; else it springs back. */
const PULL_PX = 120;
const FLICK = 0.3;
const SPRING_BACK = { type: "spring", stiffness: 500, damping: 40 } as const;
const FLASH_MS = 400;
const CONFIRM_MS = 3000;
const CORNER = "flex size-11 shrink-0 items-center justify-center";

export function AlbumUI({ queue, currentTrackIndex, immersive, onImmersive, pulled, onClose, onAbandon }: AlbumUIProps) {
  const engine = usePlayback();
  const { wantsPlay, nextTrack, previousTrack, pause, resume, normalizationEnabled, setNormalizationEnabled } = engine;
  const { end } = useReverbSession();
  const compact = useMediaQuery(COMPACT_QUERY);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const lyricsView = useLyricsView();
  const side = lyricsView === "side" && !compact;
  const { view, showNext } = useNextView();

  /** Instead of the visual on a phone, with it on a desktop. */
  const [panel, setPanel] = useState<Panel | null>(side ? "lyrics" : null);
  const [skipFlash, setSkipFlash] = useState<"prev" | "next" | null>(null);
  const [abandonConfirm, setAbandonConfirm] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const abandonTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => {
    clearTimeout(flashTimer.current);
    clearTimeout(abandonTimer.current);
  }, []);

  const skip = useCallback((dir: "prev" | "next") => {
    clearTimeout(flashTimer.current);
    setSkipFlash(dir);
    flashTimer.current = setTimeout(() => setSkipFlash(null), FLASH_MS);
    if (dir === "next") nextTrack();
    else previousTrack();
  }, [nextTrack, previousTrack]);

  const showLyrics = useCallback(() => {
    // Asked for here, whatever the setting says
    if (lyricsView === "off") useSettingsStore.getState().set("lyricsView", LYRICS_VIEWS[0]);
    setPanel("lyrics");
  }, [lyricsView]);
  const cycleLyrics = () => {
    // Beside the controls needs room, and a phone has the other modes instead of "off"
    const views = LYRICS_VIEWS.filter((v) => (desktop || v !== "side") && !(compact && v === "off"));
    const next = views[(views.indexOf(lyricsView) + 1) % views.length];
    useSettingsStore.getState().set("lyricsView", next);
    if (next === "off" && panel === "lyrics") setPanel(null);
    if (next === "side") setPanel("lyrics");
  };

  // Not from a panel, which scrolls, nor once a long press has opened a menu
  const meant = ({ event }: SwipeEventData) => !menuOpen() && !(event.target as Element).closest("[data-panel]");
  const pulling = useRef(false);
  const springBack = () => {
    pulling.current = false;
    animate(pulled, 0, SPRING_BACK);
  };
  const swipeHandlers = useSwipeable({
    onSwiping: (e) => {
      if (e.first) pulling.current = e.dir === "Down" && !immersive && meant(e);
      if (pulling.current) pulled.set(Math.max(0, e.deltaY));
    },
    onSwiped: (e) => {
      if (pulling.current) {
        pulling.current = false;
        if (e.deltaY > PULL_PX || (e.dir === "Down" && e.vxvy[1] > FLICK)) onClose();
        else springBack();
        return;
      }
      if (!meant(e)) return;
      if (e.dir === "Left") skip("next");
      if (e.dir === "Right") skip("prev");
      if (e.dir === "Up" && !immersive && !panel) showLyrics();
      if (e.dir === "Down" && immersive) onImmersive(false);
    },
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isPageShortcut(e) || e.defaultPrevented) return;
      const act = {
        ArrowLeft: () => skip("prev"),
        ArrowRight: () => skip("next"),
        " ": wantsPlay ? pause : resume,
        f: () => onImmersive(!immersive),
        // Immersive mode has its own ways out
        ...(!immersive && { ArrowUp: panel ? undefined : showLyrics, ArrowDown: () => setPanel(null), Escape: onClose }),
      }[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [skip, wantsPlay, pause, resume, immersive, onImmersive, panel, showLyrics, onClose]);

  const item = queue[currentTrackIndex];
  const { song } = item;
  const links = songLinks(song);
  const [starred, toggleStar] = useFavorite(song);
  const [rating, rate] = useRating(song);
  const line = useWaveform(song, engine.buffered);

  const abandon = () => {
    clearTimeout(abandonTimer.current);
    if (abandonConfirm) return onAbandon();
    setAbandonConfirm(true);
    abandonTimer.current = setTimeout(() => setAbandonConfirm(false), CONFIRM_MS);
  };

  const stage = (
    <ReverbStage analyserNode={engine.analyserNode} isPlaying={wantsPlay} generation={item.key} quick coverArt={song.coverArt} />
  );
  const seek = (
    <SeekBar
      className="w-full"
      progress={engine.progress}
      duration={song.duration}
      buffered={line.buffered}
      loading={engine.isBuffering || engine.isStalled}
      nextReady={compact ? undefined : engine.nextReady}
      peaks={line.peaks}
      onSeek={engine.seek}
    />
  );
  const transport = (
    <Transport unit="track" onPrevious={() => skip("prev")} onNext={() => skip("next")} before={<ShuffleButton />} after={<RepeatButton />} />
  );

  if (immersive) {
    return (
      <Immersive
        song={song}
        position={engine.position}
        isPlaying={wantsPlay}
        analyserNode={engine.analyserNode}
        stage={stage}
        controls={<>{seek}{transport}</>}
        swipe={swipeHandlers}
        onSeek={engine.seek}
        onClose={() => onImmersive(false)}
      />
    );
  }

  const menu = { songs: async () => [song], title: song.title, play: resume };
  const shownPanel = panel && (
    <div data-panel key={panel} className={cn("flex min-h-0 w-full flex-col animate-in fade-in duration-300", compact ? "flex-1" : side ? "h-[60dvh] w-1/2 min-w-0" : "max-w-lg flex-[3]")}>
      {panel === "queue" ? <QueueList /> : <SyncedLyrics key={song.id} songId={song.id} position={engine.position} onSeek={engine.seek} asked />}
    </div>
  );
  const controls = (
    <div className="flex w-full max-w-sm shrink-0 flex-col items-center gap-(--gap) max-[861px]:max-w-none">
      <div className="flex w-full items-center gap-3.5">
        <SongContextMenu {...menu}>
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            {compact && <div className="relative size-13 shrink-0 overflow-hidden rounded-lg border bg-muted"><SongCover song={song} /></div>}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[26px]/[30px] font-semibold tracking-[-0.02em]"><Link href={links.album} className="hover:underline">{song.title}</Link></p>
              <p className="mt-0.5 truncate text-[15px]/5 text-muted-foreground">
                <Link href={links.artist} className="hover:underline">{song.artist}</Link>
                {" · "}
                <Link href={links.album} className="hover:underline">{song.album}</Link>
              </p>
            </div>
          </div>
        </SongContextMenu>
        <button onClick={toggleStar} aria-label="Favorite" aria-pressed={starred} className={cn(CORNER, "-mr-2.5")}>
          <Heart className={cn("size-5.5", starred && "fill-foreground")} strokeWidth={1.75} />
        </button>
      </div>
      {seek}
      {transport}
      <div className={cn("flex items-center gap-4", compact && "mt-1")}>
        {!compact && (
          <button onClick={cycleLyrics} className={CORNER} title={`Lyrics: ${lyricsView}`} aria-label={`Lyrics: ${lyricsView}. Switch display`}>
            <Captions className={cn("size-5", lyricsView === "off" ? "opacity-35" : "opacity-80")} />
          </button>
        )}
        <StarRating rating={rating} onChange={rate} />
        {!compact && (
          <button
            onClick={() => setNormalizationEnabled(!normalizationEnabled)}
            className={CORNER}
            title={normalizationEnabled ? "Volume normalization on" : "Volume normalization off"}
            aria-label="Volume normalization"
            aria-pressed={normalizationEnabled}
          >
            <AudioLines className={cn("size-5", normalizationEnabled ? "opacity-80" : "opacity-35")} />
          </button>
        )}
      </div>
    </div>
  );
  const visual = <div className={cn("min-h-0 w-full", compact ? "flex-1" : panel && !side ? "flex-[2]" : "max-h-[50dvh] flex-1")}>{stage}</div>;

  const mode = (label: React.ReactNode, onClick: () => void, on: boolean, name?: string) => (
    <button onClick={onClick} aria-pressed={on} aria-label={name} className="flex h-full flex-1 justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
      <RowWord on={on}>{label}</RowWord>
    </button>
  );

  return (
    <div
      {...swipeHandlers}
      // Taken over by the system, such as by its own gesture
      onTouchCancel={() => { if (pulling.current) springBack(); }}
      className="mx-auto flex size-full max-w-4xl flex-col px-3 pt-2 pb-3.5 [--gap:min(28px,3.3dvh)] min-[861px]:[--gap:min(16px,1.8dvh)]"
    >
      <div className={cn("pointer-events-none absolute inset-0 z-20 flex items-center justify-center transition-opacity duration-500", skipFlash ? "opacity-100" : "opacity-0")}>
        {skipFlash === "prev" && <ChevronsLeft className="size-10 text-foreground/70" />}
        {skipFlash === "next" && <ChevronsRight className="size-10 text-foreground/70" />}
      </div>

      <div className="flex h-11 shrink-0 items-center gap-2 pr-0.5 pl-3 font-mono text-[11px] tracking-[0.1em] text-muted-foreground uppercase tabular-nums">
        {!compact && (
          <>
            <div className="relative -top-1 -left-1 size-11"><ViewToggle /></div>
            <button onClick={abandon} className="min-h-11 px-2 uppercase transition-colors hover:text-foreground">
              {abandonConfirm ? "tap again to confirm" : "back to clips"}
            </button>
          </>
        )}
        <p className={compact ? "flex-1" : "ml-auto"}>
          {String(currentTrackIndex + 1).padStart(2, "0")} / {String(queue.length).padStart(2, "0")}
          {compact && panel === "lyrics" && ` · ${lyricsView}`}
        </p>
        <SongMenu {...menu} className="text-foreground [&_svg]:size-5">
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem className="pointer-coarse:min-h-11" checked={normalizationEnabled} onCheckedChange={setNormalizationEnabled}>
            <AudioLines />
            Normalize the volume
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={onAbandon}>
            <Undo2 />
            Back to clips
          </DropdownMenuItem>
          <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={end}>
            <X />
            Stop and clear the queue
          </DropdownMenuItem>
        </SongMenu>
      </div>

      {compact ? (
        <div className="flex min-h-0 flex-1 flex-col [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-6">
          <div className={cn("flex min-h-0 w-full flex-1 flex-col [@media(max-height:500px)]:self-stretch", !panel && "px-3 pt-1", panel !== "queue" && "pb-(--gap)")}>{shownPanel ?? visual}</div>
          <div className="px-3 pb-[calc(1.72*var(--gap))] [--ext:1.5rem] [@media(max-height:500px)]:w-1/2 [@media(max-height:500px)]:pb-0 [@media(max-height:500px)]:[--ext:0px]">{controls}</div>
        </div>
      ) : (
        <div className={cn("flex min-h-0 flex-1 items-center justify-center pb-4 [--ext:1.5rem]", side && panel ? "gap-10" : "flex-col gap-4")}>
          <div className={side && panel ? "flex h-full w-1/2 min-w-0 flex-col items-center justify-center gap-4" : "contents"}>
            {visual}
            {controls}
          </div>
          {shownPanel}
        </div>
      )}

      <div className="mx-auto flex h-11.5 w-full max-w-lg shrink-0 rounded-[14px] border border-foreground/15">
        {mode(view, panel ? () => setPanel(null) : showNext, !panel, panel ? "Display" : `Display: ${view}. Switch`)}
        {mode("Lyrics", panel === "lyrics" ? cycleLyrics : showLyrics, panel === "lyrics", panel === "lyrics" ? `Lyrics: ${lyricsView}. Switch` : undefined)}
        {mode("Queue", () => setPanel("queue"), panel === "queue")}
        <button onClick={() => onImmersive(true)} title="Immersive mode (F)" aria-label="Immersive mode" className="flex h-full flex-1 justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
          <RowWord on={false}>Immerse</RowWord>
        </button>
        <button onClick={onClose} aria-label="Close the player" title="Close the player (Esc)" className="flex w-14 items-center justify-center border-l border-foreground/15 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronDown className="size-5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
