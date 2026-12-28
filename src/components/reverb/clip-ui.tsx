"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { ChevronUp, ChevronsLeft, ChevronsRight, AudioLines } from "lucide-react";
import { useSwipeable } from "react-swipeable";
import { ReverbStage } from "./stage";
import { BufferBar } from "./buffer-bar";
import { Transport } from "./transport";
import { isPageShortcut } from "@/lib/shortcut";
import { formatTime } from "@/lib/utils";
import type { Scope } from "@/lib/track-analyser";

interface ClipUIProps {
  isPlaying: boolean;
  isBuffering?: boolean;
  isNormalizing?: boolean;
  isStalled?: boolean;
  buffered?: number;
  progress: number;
  /** Clip length in seconds. */
  duration: number;
  canGoBack: boolean;
  onSkip: () => void;
  onBack: () => void;
  onCommit: () => void;
  onPauseToggle: () => void;
  analyserNode: Scope | null;
  clipGeneration?: number;
  quick?: boolean;
  coverArt?: string;
  normalizationEnabled?: boolean;
  onNormalizationToggle?: () => void;
}

const DEBOUNCE_MS = 300;
const HINTS_SEEN_KEY = "rig:reverb-hints-seen";

function haptic() {
  navigator.vibrate?.(10);
}

export function ClipUI({
  isPlaying,
  isBuffering,
  isNormalizing,
  isStalled,
  buffered = 0,
  progress,
  duration,
  canGoBack,
  onSkip,
  onBack,
  onCommit,
  onPauseToggle,
  analyserNode,
  clipGeneration,
  quick,
  coverArt,
  normalizationEnabled,
  onNormalizationToggle,
}: ClipUIProps) {
  const [skipFlash, setSkipFlash] = useState<"prev" | "next" | null>(null);
  const [scopeDip, setScopeDip] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNavRef = useRef(0);
  const hintsRef = useRef(false);

  // Show gesture hints on first visit
  useEffect(() => {
    if (typeof localStorage === "undefined") return;
    if (!localStorage.getItem(HINTS_SEEN_KEY)) {
      setShowHints(true);
      hintsRef.current = true;
    }
  }, []);

  const flashSkip = useCallback((dir: "prev" | "next") => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setSkipFlash(dir);
    flashTimer.current = setTimeout(() => setSkipFlash(null), 400);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
      if (dipTimer.current) clearTimeout(dipTimer.current);
    };
  }, []);

  // Stable identity — reads from ref to avoid cascade
  const dismissHints = useCallback(() => {
    if (hintsRef.current) {
      hintsRef.current = false;
      setShowHints(false);
      localStorage.setItem(HINTS_SEEN_KEY, "1");
    }
  }, []);

  /** Debounced navigation — returns false if within cooldown */
  const tryNav = useCallback(() => {
    const now = Date.now();
    if (now - lastNavRef.current < DEBOUNCE_MS) return false;
    lastNavRef.current = now;
    dismissHints();
    setScopeDip(true);
    if (dipTimer.current) clearTimeout(dipTimer.current);
    dipTimer.current = setTimeout(() => setScopeDip(false), 150);
    return true;
  }, [dismissHints]);

  const handleSkip = useCallback(() => {
    if (!tryNav()) return;
    flashSkip("next");
    haptic();
    onSkip();
  }, [tryNav, flashSkip, onSkip]);

  const handleBack = useCallback(() => {
    if (!canGoBack || !tryNav()) return;
    flashSkip("prev");
    haptic();
    onBack();
  }, [canGoBack, tryNav, flashSkip, onBack]);

  const handleCommit = useCallback(() => {
    if (!tryNav()) return;
    haptic();
    onCommit();
  }, [tryNav, onCommit]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: handleSkip,
    onSwipedRight: handleBack,
    onSwipedUp: handleCommit,
    preventScrollOnSwipe: true,
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isPageShortcut(e)) return;
      switch (e.key) {
        case "ArrowLeft": e.preventDefault(); handleBack(); break;
        case "ArrowRight": e.preventDefault(); handleSkip(); break;
        case "ArrowUp": e.preventDefault(); handleCommit(); break;
        case " ": e.preventDefault(); dismissHints(); onPauseToggle(); break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleSkip, handleBack, handleCommit, onPauseToggle, dismissHints]);

  const loading = !!(isBuffering || isNormalizing);

  return (
    <div {...swipeHandlers} className="relative flex flex-col items-center w-full">
      {/* Skip direction indicator */}
      <div className={`absolute inset-0 flex items-center justify-center z-20 pointer-events-none transition-opacity duration-500 ${skipFlash ? "opacity-100" : "opacity-0"}`}>
        {skipFlash === "prev" && <ChevronsLeft className="size-10 text-foreground/70" />}
        {skipFlash === "next" && <ChevronsRight className="size-10 text-foreground/70" />}
      </div>

      {/* First-visit gesture hints */}
      {showHints && (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center bg-background/90 animate-in fade-in duration-500"
          onClick={dismissHints}
        >
          <div className="text-center space-y-3 text-foreground/80 text-xs tracking-wider">
            <div className="space-y-3 pointer-coarse:hidden">
              <p><kbd>→</kbd> skip, <kbd>←</kbd> back</p>
              <p><kbd>↑</kbd> play the album</p>
              <p><kbd>space</kbd> pause</p>
            </div>
            <div className="hidden space-y-3 pointer-coarse:block">
              <p>swipe left to skip, right to go back</p>
              <p>swipe up to play the album</p>
            </div>
            <p className="pt-2 text-muted-foreground">tap to dismiss</p>
          </div>
        </div>
      )}

      {/* Oscilloscope — brief opacity dip on clip transition */}
      <div
        className="w-full h-[38dvh] min-[861px]:h-[50dvh] shrink-0 transition-opacity duration-150"
        style={{ opacity: scopeDip ? 0.4 : 1 }}
      >
        <ReverbStage analyserNode={analyserNode} isPlaying={isPlaying} generation={clipGeneration} quick={quick} coverArt={coverArt} />
      </div>

      {/* Controls */}
      <div className="flex flex-col items-center gap-6 pt-6 shrink-0">
        <div className="flex flex-col items-center gap-2">
          <span className="font-mono text-xs tabular-nums tracking-wider text-muted-foreground">
            {isBuffering ? "buffering" : isNormalizing ? "normalizing" : isStalled ? "waiting for network" : `${formatTime(progress * duration)} / ${formatTime(duration)}`}
          </span>
          <div className="w-48">
            <BufferBar progress={progress} buffered={buffered} loading={loading || !!isStalled} />
          </div>
        </div>

        <Transport
          unit="clip"
          isPlaying={isPlaying}
          loading={loading}
          onPauseToggle={onPauseToggle}
          onPrevious={handleBack}
          onNext={handleSkip}
          canGoBack={canGoBack}
        />

        <div className="flex items-center gap-4">
          <button
            onClick={handleCommit}
            className="flex flex-col items-center gap-1 px-4 py-1.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronUp className="size-4" />
            <span className="text-xs tracking-[0.2em] uppercase">play album</span>
          </button>
          {onNormalizationToggle && (
            <button
              onClick={onNormalizationToggle}
              className="size-11 flex items-center justify-center transition-opacity"
              title={normalizationEnabled ? "Volume normalization on" : "Volume normalization off"}
              aria-label="Volume normalization"
              aria-pressed={normalizationEnabled}
            >
              <AudioLines className={`size-4 ${normalizationEnabled ? "opacity-80" : "opacity-35"}`} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
