"use client";

import Link from "next/link";
import { useRef, useEffect, useCallback, useState } from "react";
import { ChevronsLeft, ChevronsRight, Heart, ChevronUp, ChevronDown, AudioLines, Captions, Maximize2 } from "lucide-react";
import { useSwipeable, type SwipeEventData } from "react-swipeable";
import { Immersive } from "./immersive";
import { ReverbStage } from "./stage";
import { SeekBar } from "./seek-bar";
import { SongContextMenu } from "@/components/library/song-menu";
import { SongList } from "@/components/playback/song-list";
import { RepeatButton, ShuffleButton } from "./queue-modes";
import { Transport } from "./transport";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { SyncedLyrics, useLyricsView } from "./synced-lyrics";
import { StarRating } from "./star-rating";
import { songLinks } from "@/lib/album-path";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { menuOpen } from "@/lib/menu-open";
import { isPageShortcut } from "@/lib/shortcut";
import { useFavorite } from "@/hooks/use-favorite";
import { useRating } from "@/hooks/use-rating";
import { useWaveform } from "@/hooks/use-waveform";
import type { QueueItem } from "@/app/reverb/reducer";
import { LYRICS_VIEWS, useSettingsStore } from "@/stores/settings-store";
import type { Scope } from "@/lib/track-analyser";

interface AlbumUIProps {
  queue: QueueItem[];
  currentTrackIndex: number;
  progress: number;
  position: number;
  isPlaying: boolean;
  isLoading?: boolean;
  buffered?: number;
  nextReady?: boolean;
  onPauseToggle: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSelectTrack: (index: number) => void;
  onRemove: (key: number) => void;
  onMove: (key: number, before: number | null) => void;
  onSeek: (time: number) => void;
  onAbandon?: () => void;
  analyserNode: Scope | null;
  normalizationEnabled?: boolean;
  onNormalizationToggle?: () => void;
  immersive?: boolean;
  onImmersive?: (immersive: boolean) => void;
  /** Back to the page the player was opened from. */
  onPutAway?: () => void;
}

const TABS = ["lyrics", "queue"] as const;
type PanelTab = (typeof TABS)[number];

export function AlbumUI({
  queue,
  currentTrackIndex,
  progress,
  position,
  isPlaying,
  isLoading,
  buffered = 0,
  nextReady,
  onPauseToggle,
  onNextTrack,
  onPrevTrack,
  onSelectTrack,
  onRemove,
  onMove,
  onSeek,
  onAbandon,
  analyserNode,
  normalizationEnabled,
  onNormalizationToggle,
  immersive,
  onImmersive,
  onPutAway,
}: AlbumUIProps) {
  const [skipFlash, setSkipFlash] = useState<"prev" | "next" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<PanelTab>("lyrics");
  const [abandonConfirm, setAbandonConfirm] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abandonTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashSkip = useCallback((dir: "prev" | "next") => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setSkipFlash(dir);
    flashTimer.current = setTimeout(() => setSkipFlash(null), 400);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
      if (abandonTimer.current) clearTimeout(abandonTimer.current);
    };
  }, []);

  // Not from the panel, which scrolls and has menus at a long press
  const meant = ({ event }: SwipeEventData) => !menuOpen() && !(event.target as Element).closest("[data-panel]");
  const swipeHandlers = useSwipeable({
    onSwipedLeft: (e) => { if (meant(e)) { flashSkip("next"); onNextTrack(); } },
    onSwipedRight: (e) => { if (meant(e)) { flashSkip("prev"); onPrevTrack(); } },
    onSwipedUp: (e) => { if (meant(e) && !immersive) setExpanded(true); },
    onSwipedDown: (e) => {
      if (!meant(e)) return;
      if (immersive) onImmersive?.(false);
      else if (expanded) setExpanded(false);
      else onPutAway?.();
    },
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isPageShortcut(e)) return;
      switch (e.key) {
        case "ArrowLeft": e.preventDefault(); flashSkip("prev"); onPrevTrack(); break;
        case "ArrowRight": e.preventDefault(); flashSkip("next"); onNextTrack(); break;
        case "ArrowUp": if (!immersive) { e.preventDefault(); setExpanded(true); } break;
        case "ArrowDown": if (!immersive) { e.preventDefault(); setExpanded(false); } break;
        case " ": e.preventDefault(); onPauseToggle(); break;
        case "f": e.preventDefault(); onImmersive?.(!immersive); break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onNextTrack, onPrevTrack, onPauseToggle, flashSkip, immersive, onImmersive]);

  const shuffled = useReverbSession().state.unshuffled !== null;
  const current = queue[currentTrackIndex];
  const currentSong = current?.song;
  const links = currentSong && songLinks(currentSong);
  const [isStarred, handleToggleStar] = useFavorite(currentSong);
  const seekLine = useWaveform(currentSong, buffered);
  const songId = currentSong?.id;
  const [currentRating, handleSetRating] = useRating(currentSong);

  const lyricsView = useLyricsView();
  const side = lyricsView === "side";
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const tabs: readonly PanelTab[] = lyricsView === "off" ? TABS.filter((t) => t !== "lyrics") : TABS;
  const shownTab = tabs.includes(tab) ? tab : tabs[0];
  const cycleLyrics = () => {
    // "side" doesn't exist on phones, so the cycle skips it there
    const views = LYRICS_VIEWS.filter((v) => desktop || v !== "side");
    useSettingsStore.getState().set("lyricsView", views[(views.indexOf(lyricsView) + 1) % views.length]);
  };

  const handleAbandon = useCallback(() => {
    if (!onAbandon) return;
    if (!abandonConfirm) {
      setAbandonConfirm(true);
      abandonTimer.current = setTimeout(() => setAbandonConfirm(false), 3000);
      return;
    }
    if (abandonTimer.current) clearTimeout(abandonTimer.current);
    setAbandonConfirm(false);
    onAbandon();
  }, [onAbandon, abandonConfirm]);

  const panel = (
    <>
      <div role="tablist" className="flex justify-center gap-2 pt-2 shrink-0">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={t === shownTab}
            onClick={() => setTab(t)}
            className={`px-3 min-h-9 pointer-coarse:min-h-11 text-xs tracking-[0.2em] uppercase transition-colors ${
              t === shownTab ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {shownTab === "queue" ? (
        <SongList queue shuffled={shuffled} name="the queue" items={queue} current={currentTrackIndex} onSelect={onSelectTrack} onRemove={onRemove} onMove={onMove} />
      ) : (
        songId && <SyncedLyrics key={songId} songId={songId} position={position} onSeek={onSeek} />
      )}
    </>
  );

  const stage = (
    <ReverbStage
      analyserNode={analyserNode}
      isPlaying={isPlaying}
      generation={current?.key}
      quick
      coverArt={currentSong?.coverArt}
    />
  );
  const seek = currentSong && (
    <SeekBar
      className="w-full"
      progress={progress}
      duration={currentSong.duration}
      buffered={seekLine.buffered}
      loading={!!isLoading}
      nextReady={nextReady}
      peaks={seekLine.peaks}
      onSeek={onSeek}
    />
  );
  const transport = (
    <Transport
      unit="track"
      isPlaying={isPlaying}
      loading={isLoading}
      onPauseToggle={onPauseToggle}
      onPrevious={onPrevTrack}
      onNext={onNextTrack}
      before={<ShuffleButton />}
      after={<RepeatButton />}
    />
  );

  if (immersive && currentSong) {
    return (
      <Immersive
        song={currentSong}
        position={position}
        isPlaying={isPlaying}
        analyserNode={analyserNode}
        stage={stage}
        controls={<>{seek}{transport}</>}
        swipe={swipeHandlers}
        onSeek={onSeek}
        onClose={() => onImmersive?.(false)}
      />
    );
  }

  return (
    <div
      {...swipeHandlers}
      className="relative flex flex-col items-center justify-center w-full h-full touch-pinch-zoom animate-in fade-in slide-in-from-bottom-2 duration-500"
    >
      {/* Skip direction indicator */}
      <div className={`absolute inset-0 flex items-center justify-center z-20 pointer-events-none transition-opacity duration-500 ${skipFlash ? "opacity-100" : "opacity-0"}`}>
        {skipFlash === "prev" && <ChevronsLeft className="size-10 text-foreground/70" />}
        {skipFlash === "next" && <ChevronsRight className="size-10 text-foreground/70" />}
      </div>

      {/* Clear of the display toggle in the page's corner on phones */}
      {onAbandon && (
        <button
          onClick={handleAbandon}
          className="absolute top-1 left-6 min-[861px]:left-2 z-20 text-xs tracking-wider uppercase text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 min-h-11 px-2"
        >
          {abandonConfirm ? "tap again to confirm" : "back to clips"}
        </button>
      )}
      <div className="absolute top-1 right-0 z-20 min-h-11 flex items-center font-mono text-xs tabular-nums text-muted-foreground">
        {currentTrackIndex + 1} / {queue.length}
        {onImmersive && (
          <button
            onClick={() => onImmersive(true)}
            className="-mr-4 flex size-11 items-center justify-center transition-colors hover:text-foreground"
            aria-label="Immersive mode"
            title="Immersive mode (F)"
          >
            <Maximize2 className="size-4" />
          </button>
        )}
      </div>

      <div className={side ? "flex items-center gap-10 w-full" : "contents"}>
      <div className={side ? "flex flex-col items-center w-1/2 min-w-0 shrink-0" : "contents"}>
      {/* Oscilloscope — transitions between heights */}
      <div
        className={`w-full shrink-0 transition-[height] duration-300 ease-in-out ${
          expanded && !side ? "h-[25dvh]" : "h-[38dvh] min-[861px]:h-[50dvh]"
        }`}
      >
        {stage}
      </div>

      {/* Controls */}
      <div className="flex flex-col items-center gap-3 pt-3 w-full max-w-sm shrink-0">
        {currentSong && links && (
          <>
            <div className="flex items-center gap-2 w-full">
              <SongContextMenu songs={async () => [currentSong]} title={currentSong.title} play={() => { if (!isPlaying) onPauseToggle(); }}>
                <div className="flex-1 min-w-0">
                  <p className="text-xl font-semibold tracking-tight truncate"><Link href={links.album} className="hover:underline pointer-coarse:block pointer-coarse:py-1.5">{currentSong.title}</Link></p>
                  <p className="text-sm text-muted-foreground truncate">
                    <Link href={links.artist} className="hover:underline">{currentSong.artist}</Link>
                    {" · "}
                    <Link href={links.album} className="hover:underline">{currentSong.album}</Link>
                  </p>
                </div>
              </SongContextMenu>
              <button
                onClick={handleToggleStar}
                aria-label="Favorite"
                aria-pressed={isStarred}
                className="size-11 shrink-0 flex items-center justify-center"
              >
                <Heart className={`size-5 ${isStarred ? "fill-foreground" : ""}`} />
              </button>
            </div>
            {seek}
          </>
        )}

        {transport}

        {/* Rating, lyrics and volume */}
        <div className="flex items-center gap-6">
          <button
            onClick={cycleLyrics}
            className="size-11 flex items-center justify-center"
            title={`Lyrics: ${lyricsView}`}
            aria-label={`Lyrics: ${lyricsView}. Switch display`}
          >
            <Captions className={`size-5 ${lyricsView === "off" ? "opacity-35" : "opacity-80"}`} />
          </button>
          <StarRating rating={currentRating} onChange={handleSetRating} />
          {onNormalizationToggle && (
            <button
              onClick={onNormalizationToggle}
              className="size-11 flex items-center justify-center transition-opacity"
              title={normalizationEnabled ? "Volume normalization on" : "Volume normalization off"}
              aria-label="Volume normalization"
              aria-pressed={normalizationEnabled}
            >
              <AudioLines className={`size-5 ${normalizationEnabled ? "opacity-80" : "opacity-35"}`} />
            </button>
          )}
        </div>
      </div>

      </div>

      {/* Lyrics and queue: beside the controls on a desktop set to "side", in the drawer otherwise */}
      {side && <div data-panel className="w-1/2 h-[60dvh] min-w-0 flex flex-col animate-in fade-in duration-300">{panel}</div>}
      </div>

      {expanded && !side && (
        <div data-panel className="w-full max-w-lg min-h-0 h-[40dvh] flex flex-col animate-in fade-in duration-300">{panel}</div>
      )}

      {/* The drawer has nothing to add when the panel is already beside the controls */}
      {!side && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="px-8 py-3 text-muted-foreground hover:text-foreground transition-colors"
          aria-label={expanded ? "Hide lyrics and queue" : "Show lyrics and queue"}
        >
          {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </button>
      )}
    </div>
  );
}
