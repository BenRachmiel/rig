"use client";

import { useRef, useEffect, useCallback, useState } from "react";
import { ChevronsLeft, ChevronsRight, Heart, ChevronUp, ChevronDown, AudioLines, Captions } from "lucide-react";
import { useSwipeable } from "react-swipeable";
import { ReverbStage } from "./stage";
import { SeekBar } from "./seek-bar";
import { TrackList } from "./track-list";
import { Transport } from "./transport";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY, SyncedLyrics, useLyricsView } from "./synced-lyrics";
import { StarRating } from "./star-rating";
import { isPageShortcut } from "@/lib/shortcut";
import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import type { Annotation } from "@/app/reverb/reducer";
import { useNavStore } from "@/stores/nav-store";
import { LYRICS_VIEWS, useSettingsStore } from "@/stores/settings-store";
import type { AlbumWithSongsID3 } from "@/types/api";

interface AlbumUIProps {
  album: AlbumWithSongsID3;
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
  onSeek: (time: number) => void;
  onAbandon?: () => void;
  annotations: Record<string, Annotation>;
  onAnnotate: (songId: string, change: Annotation) => void;
  analyserNode: AnalyserNode | null;
  normalizationEnabled?: boolean;
  onNormalizationToggle?: () => void;
}

const TABS = ["lyrics", "tracks"] as const;
type PanelTab = (typeof TABS)[number];

export function AlbumUI({
  album,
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
  onSeek,
  onAbandon,
  annotations,
  onAnnotate,
  analyserNode,
  normalizationEnabled,
  onNormalizationToggle,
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

  // Sync expanded state to mobile nav
  useEffect(() => {
    if (expanded) useNavStore.getState().showMobileNav();
    else useNavStore.getState().hideMobileNav();
  }, [expanded]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => { flashSkip("next"); onNextTrack(); },
    onSwipedRight: () => { flashSkip("prev"); onPrevTrack(); },
    onSwipedUp: () => setExpanded(true),
    onSwipedDown: () => setExpanded(false),
    preventScrollOnSwipe: true,
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isPageShortcut(e)) return;
      switch (e.key) {
        case "ArrowLeft": e.preventDefault(); flashSkip("prev"); onPrevTrack(); break;
        case "ArrowRight": e.preventDefault(); flashSkip("next"); onNextTrack(); break;
        case "ArrowUp": e.preventDefault(); setExpanded(true); break;
        case "ArrowDown": e.preventDefault(); setExpanded(false); break;
        case " ": e.preventDefault(); onPauseToggle(); break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onNextTrack, onPrevTrack, onPauseToggle, flashSkip]);

  const currentSong = album.song[currentTrackIndex];
  const songId = currentSong?.id;
  const annotation = songId ? annotations[songId] : undefined;
  const isStarred = annotation?.starred ?? !!currentSong?.starred;
  const currentRating = annotation?.rating ?? currentSong?.userRating ?? 0;

  // Both show the change at once and take it back if it fails
  const handleToggleStar = () => {
    if (!songId) return;
    onAnnotate(songId, { starred: !isStarred });
    (isStarred ? reverbApi.unstar : reverbApi.star)(songId).catch((e) => {
      onAnnotate(songId, { starred: isStarred });
      reportError("Could not change the favorite")(e);
    });
  };

  const handleSetRating = (rating: number) => {
    if (!songId) return;
    onAnnotate(songId, { rating });
    reverbApi.setRating(songId, rating).catch((e) => {
      onAnnotate(songId, { rating: currentRating });
      reportError("Could not save the rating")(e);
    });
  };

  const lyricsView = useLyricsView();
  const side = lyricsView === "side";
  const desktop = useMediaQuery(DESKTOP_QUERY);
  // Phones keep these in the drawer; a desktop has room to show them always
  const showDetails = expanded || desktop;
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
            className={`px-3 min-h-9 pointer-coarse:min-h-11 text-[10px] tracking-[0.2em] uppercase transition-opacity ${
              t === shownTab ? "opacity-90" : "opacity-40 hover:opacity-70"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {shownTab === "tracks" ? (
        <TrackList songs={album.song} current={currentTrackIndex} onSelect={onSelectTrack} />
      ) : (
        songId && <SyncedLyrics key={songId} songId={songId} position={position} />
      )}
    </>
  );

  return (
    <div
      {...swipeHandlers}
      // The open drawer brings up the phone nav bar, which would cover the collapse button
      className={`relative flex flex-col items-center justify-center w-full h-full animate-in fade-in slide-in-from-bottom-2 duration-500 ${expanded ? "max-[861px]:pb-14" : ""}`}
    >
      {/* Skip direction indicator */}
      <div className={`absolute inset-0 flex items-center justify-center z-20 pointer-events-none transition-opacity duration-500 ${skipFlash ? "opacity-100" : "opacity-0"}`}>
        {skipFlash === "prev" && <ChevronsLeft className="size-10 text-foreground/70" />}
        {skipFlash === "next" && <ChevronsRight className="size-10 text-foreground/70" />}
      </div>

      {/* Clear of the display toggle in the page's corner on phones */}
      {showDetails && onAbandon && (
        <button
          onClick={handleAbandon}
          className="absolute top-1 left-6 min-[861px]:left-2 z-20 text-[10px] tracking-wider uppercase opacity-60 hover:opacity-100 transition-opacity flex items-center gap-1 min-h-11 px-2"
        >
          {abandonConfirm ? "tap again to confirm" : "back to clips"}
        </button>
      )}

      <div className={side ? "flex items-center gap-10 w-full" : "contents"}>
      <div className={side ? "flex flex-col items-center w-1/2 min-w-0 shrink-0" : "contents"}>
      {/* Oscilloscope — transitions between heights */}
      <div
        className="w-full shrink-0 transition-[height] duration-300 ease-in-out"
        style={{ height: expanded && !side ? "25dvh" : "50dvh" }}
      >
        <ReverbStage
          analyserNode={analyserNode}
          isPlaying={isPlaying}
          generation={currentTrackIndex}
          quick
          coverArt={currentSong?.coverArt || album.coverArt}
        />
      </div>

      {/* Controls */}
      <div className="flex flex-col items-center gap-3 pt-3 shrink-0">
        <div className="text-center space-y-1">
          <span className="text-[10px] tabular-nums tracking-wider opacity-60">
            {currentTrackIndex + 1} / {album.songCount}
          </span>
          {currentSong && (
            <p className="text-sm opacity-80">{currentSong.title}</p>
          )}
          {currentSong && currentSong.artist !== album.artist && (
            <p className="text-xs opacity-60">{currentSong.artist}</p>
          )}
        </div>

        {currentSong && (
          <SeekBar
            progress={progress}
            duration={currentSong.duration}
            buffered={buffered}
            loading={!!isLoading}
            nextReady={nextReady}
            onSeek={onSeek}
          />
        )}

        <p className="text-xs tracking-wider opacity-60 text-center">
          {album.artist} — {album.name}
        </p>

        <Transport
          unit="track"
          isPlaying={isPlaying}
          loading={isLoading}
          onPauseToggle={onPauseToggle}
          onPrevious={onPrevTrack}
          onNext={onNextTrack}
        />

        {/* Favorite, rating, lyrics and volume */}
        <div
          inert={!showDetails}
          className={`flex items-center gap-6 transition-all duration-300 overflow-hidden ${
            showDetails ? "opacity-100 h-auto pt-2" : "opacity-0 h-0"
          }`}
        >
          <button
            onClick={handleToggleStar}
            aria-label="Favorite"
            aria-pressed={isStarred}
            className="size-11 flex items-center justify-center transition-colors"
          >
            <Heart
              className={`size-5 ${
                isStarred ? "fill-foreground/80 text-foreground/80" : "text-foreground/50"
              }`}
            />
          </button>
          <StarRating rating={currentRating} onChange={handleSetRating} />
          <button
            onClick={cycleLyrics}
            className="size-11 flex items-center justify-center transition-opacity"
            title={`Lyrics: ${lyricsView}`}
            aria-label={`Lyrics: ${lyricsView}. Switch display`}
          >
            <Captions className={`size-5 ${lyricsView === "off" ? "opacity-35" : "opacity-80"}`} />
          </button>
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

      {/* Lyrics and tracks: beside the controls on a desktop set to "side", in the drawer otherwise */}
      {side && <div className="w-1/2 h-[60dvh] min-w-0 flex flex-col animate-in fade-in duration-300">{panel}</div>}
      </div>

      {expanded && !side && (
        <div className="w-full max-w-lg min-h-0 h-[40dvh] flex flex-col animate-in fade-in duration-300">{panel}</div>
      )}

      {/* The drawer has nothing to add when the panel is already beside the controls */}
      {!side && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="px-8 py-3 opacity-50 hover:opacity-100 transition-opacity"
          aria-label={expanded ? "Hide lyrics and tracks" : "Show lyrics and tracks"}
        >
          {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </button>
      )}
    </div>
  );
}
