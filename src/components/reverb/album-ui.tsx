"use client";

import { useRef, useEffect, useCallback, useState } from "react";
import { Play, Pause, SkipBack, SkipForward, ChevronsLeft, ChevronsRight, Heart, ChevronUp, ChevronDown, AudioLines, Captions } from "lucide-react";
import { useSwipeable } from "react-swipeable";
import { ReverbStage } from "./stage";
import { BufferBar } from "./buffer-bar";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY, SyncedLyrics, useLyricsView } from "./synced-lyrics";
import { StarRating } from "./star-rating";
import { formatTime } from "@/lib/utils";
import { reverbApi } from "@/lib/reverb-api";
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
  onAbandon?: () => void;
  analyserNode: AnalyserNode | null;
  normalizationEnabled?: boolean;
  onNormalizationToggle?: () => void;
}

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
  onAbandon,
  analyserNode,
  normalizationEnabled,
  onNormalizationToggle,
}: AlbumUIProps) {
  const [skipFlash, setSkipFlash] = useState<"prev" | "next" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [starredSet, setStarredSet] = useState<Set<string>>(new Set());
  // Ratings set this session; anything else falls back to the song's own userRating
  const [ratings, setRatings] = useState<Map<string, number>>(new Map());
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

  // Load starred status for album songs
  useEffect(() => {
    reverbApi.getStarred().then((songs) => {
      const albumSongIds = new Set(album.song.map((s) => s.id));
      const starred = new Set(songs.filter((s) => albumSongIds.has(s.id)).map((s) => s.id));
      setStarredSet(starred);
    }).catch(() => {});
  }, [album]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => { flashSkip("next"); onNextTrack(); },
    onSwipedRight: () => { flashSkip("prev"); onPrevTrack(); },
    onSwipedUp: () => setExpanded(true),
    onSwipedDown: () => setExpanded(false),
    preventScrollOnSwipe: true,
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.target as HTMLElement).isContentEditable) return;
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
  const isStarred = songId ? starredSet.has(songId) : false;
  const currentRating = songId ? (ratings.get(songId) ?? currentSong?.userRating ?? 0) : 0;

  const handleToggleStar = useCallback(() => {
    if (!songId) return;
    const wasStarred = starredSet.has(songId);
    // Optimistic update
    setStarredSet((prev) => {
      const next = new Set(prev);
      if (wasStarred) next.delete(songId);
      else next.add(songId);
      return next;
    });
    const api = wasStarred ? reverbApi.unstar : reverbApi.star;
    api(songId).catch(() => {
      // Revert on error
      setStarredSet((prev) => {
        const next = new Set(prev);
        if (wasStarred) next.add(songId);
        else next.delete(songId);
        return next;
      });
    });
  }, [songId, starredSet]);

  const handleSetRating = useCallback(
    (rating: number) => {
      if (!songId) return;
      const prevRating = ratings.get(songId) ?? currentSong?.userRating ?? 0;
      setRatings((prev) => new Map(prev).set(songId, rating));
      reverbApi.setRating(songId, rating).catch(() => {
        setRatings((prev) => new Map(prev).set(songId, prevRating));
      });
    },
    [songId, ratings, currentSong],
  );

  const lyricsView = useLyricsView();
  const side = lyricsView === "side";
  const desktop = useMediaQuery(DESKTOP_QUERY);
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

  return (
    <div
      {...swipeHandlers}
      // The open drawer brings up the phone nav bar, which would cover the collapse button
      className={`relative flex flex-col items-center justify-center w-full h-full animate-in fade-in slide-in-from-bottom-2 duration-500 ${expanded ? "max-[861px]:pb-14" : ""}`}
    >
      {/* Skip direction indicator */}
      <div className={`absolute inset-0 flex items-center justify-center z-20 pointer-events-none transition-opacity duration-500 ${skipFlash ? "opacity-100" : "opacity-0"}`}>
        {skipFlash === "prev" && <ChevronsLeft className="size-10 text-white/70" />}
        {skipFlash === "next" && <ChevronsRight className="size-10 text-white/70" />}
      </div>

      {/* Desktop ghost buttons */}
      <button
        onClick={onPrevTrack}
        className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 p-4 opacity-0 hover:opacity-20 transition-opacity z-10"
      >
        <SkipBack className="size-4" />
      </button>
      <button
        onClick={onNextTrack}
        className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 p-4 opacity-0 hover:opacity-20 transition-opacity z-10"
      >
        <SkipForward className="size-4" />
      </button>

      {/* Back to rediscover (visible when expanded) */}
      {expanded && onAbandon && (
        <button
          onClick={handleAbandon}
          className="absolute top-2 left-2 z-20 text-[10px] tracking-wider uppercase opacity-60 hover:opacity-100 transition-opacity flex items-center gap-1 min-h-11 px-2"
        >
          {abandonConfirm ? "tap again to confirm" : "back to rediscover"}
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
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs tabular-nums tracking-wider opacity-55">
              {formatTime(progress * currentSong.duration)} / {formatTime(currentSong.duration)}
            </span>
            <BufferBar progress={progress} buffered={buffered} loading={!!isLoading} nextReady={nextReady} />
          </div>
        )}

        <p className="text-xs tracking-wider opacity-60 text-center">
          {album.artist} — {album.name}
        </p>

        <button
          onClick={onPauseToggle}
          className="size-14 rounded-full flex items-center justify-center transition-colors"
          style={{
            border: "1px solid oklch(var(--rv-fg-oklch) / calc(0.1 + var(--rv-peak) * 0.15))",
          }}
        >
          {isPlaying ? (
            <Pause className="size-5" style={{ opacity: "calc(0.6 + var(--rv-energy) * 0.4)" }} />
          ) : (
            <Play className="size-5 ml-0.5" style={{ opacity: "calc(0.6 + var(--rv-energy) * 0.4)" }} />
          )}
        </button>

        {/* Favorite + Rating (visible when expanded) */}
        <div
          className={`flex items-center gap-6 transition-all duration-300 overflow-hidden ${
            expanded ? "opacity-100 h-auto pt-2" : "opacity-0 h-0"
          }`}
        >
          <button
            onClick={handleToggleStar}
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
            >
              <AudioLines className={`size-5 ${normalizationEnabled ? "opacity-80" : "opacity-35"}`} />
            </button>
          )}
        </div>
      </div>

      </div>

      {/* Side-by-side lyrics, desktop only */}
      {side && (
        <div className="w-1/2 h-[60dvh] min-w-0 flex flex-col animate-in fade-in duration-300">
          {songId && <SyncedLyrics key={songId} songId={songId} position={position} />}
        </div>
      )}
      </div>

      {/* Lyrics (always rendered when expanded for stable layout) */}
      {expanded && !side && (
        <div className="w-full max-w-lg min-h-0 max-h-[40dvh] flex flex-col animate-in fade-in duration-300">
          {songId && (
            <SyncedLyrics
              key={songId}
              songId={songId}
              position={position}
            />
          )}
        </div>
      )}

      {/* Drawer expand/collapse hint */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="px-8 py-3 opacity-50 hover:opacity-100 transition-opacity"
        aria-label={expanded ? "Hide track details" : "Show track details"}
      >
        {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
      </button>
    </div>
  );
}
