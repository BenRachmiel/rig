"use client";

import { Suspense, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useAudioReactivity } from "@/hooks/use-audio-reactivity";
import { ClipUI } from "@/components/reverb/clip-ui";
import { AlbumUI } from "@/components/reverb/album-ui";
import { ViewToggle } from "@/components/reverb/stage";

export default function ReverbPage() {
  return (
    <Suspense>
      <ReverbPageInner />
    </Suspense>
  );
}

function ReverbPageInner() {
  const searchParams = useSearchParams();
  const engine = usePlayback();
  const { state, dispatch, commit, loadAlbum, retry } = useReverbSession();
  const reactivityRef = useAudioReactivity(engine.analyserNode, engine.isPlaying);
  const lastDirectParamsRef = useRef<string>("");

  // Direct album load from URL params (?artist=...&album=...)
  useEffect(() => {
    const artist = searchParams.get("artist");
    const album = searchParams.get("album");
    if (!artist || !album) return;

    const trackParam = searchParams.get("track");
    const startIndex = trackParam ? Math.max(0, parseInt(trackParam, 10) - 1) : 0;

    // Deduplicate: skip if we already processed these exact params
    const paramsKey = `${artist}\0${album}\0${trackParam ?? ""}`;
    if (paramsKey === lastDirectParamsRef.current) return;
    lastDirectParamsRef.current = paramsKey;

    loadAlbum(artist, album, startIndex);
    // Coming back to this entry must show the album where it is, not start it over
    window.history.replaceState(null, "", "/reverb");
  }, [searchParams, loadAlbum]);

  const handlePauseToggle = useCallback(() => {
    if (engine.isPlaying) engine.pause();
    else engine.resume();
  }, [engine]);

  const handleSkip = useCallback(() => dispatch({ type: "SKIP", manual: true }), [dispatch]);
  const handleBack = useCallback(() => dispatch({ type: "BACK" }), [dispatch]);
  const handleAbandon = useCallback(() => {
    engine.stop();
    dispatch({ type: "ABANDON_ALBUM" });
  }, [engine, dispatch]);
  const handleStart = useCallback(() => dispatch({ type: "RESTART" }), [dispatch]);

  return (
    <div
      ref={reactivityRef}
      onClick={(e) => {
        // A clicked button (detail counts pointer clicks) keeps focus, and Space would press it again instead of pausing
        if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
      }}
      className="relative bg-background text-foreground/90 overflow-hidden h-full"
    >
      <ViewToggle />
      {/* Content */}
      <div className="flex flex-col items-center justify-center h-full px-6 max-w-sm md:max-w-2xl lg:max-w-4xl mx-auto">
        {/* Idle */}
        {state.phase === "idle" && !state.error && (
          <div className="flex flex-col items-center gap-4 animate-in fade-in duration-500">
            <span className="text-sm font-light tracking-[0.3em] uppercase text-muted-foreground">
              reverb
            </span>
            <div className="w-12 h-px bg-foreground/20" />
            <button
              onClick={handleStart}
              className="px-6 py-3 text-xs tracking-[0.2em] uppercase text-muted-foreground hover:text-foreground transition-colors"
            >
              begin
            </button>
          </div>
        )}

        {/* Loading — clip pool fetch */}
        {state.phase === "loading" && (
          <div className="flex flex-col items-center gap-3 animate-in fade-in duration-300">
            <div className="flex items-center gap-2">
              <div className="size-1 rounded-full bg-foreground/30 animate-pulse" />
              <div className="size-1 rounded-full bg-foreground/30 animate-pulse" style={{ animationDelay: "150ms" }} />
              <div className="size-1 rounded-full bg-foreground/30 animate-pulse" style={{ animationDelay: "300ms" }} />
            </div>
            <span className="text-xs tracking-[0.2em] uppercase text-muted-foreground">
              fetching clips
            </span>
          </div>
        )}

        {/* Loading — album metadata fetch (skeleton) */}
        {state.phase === "album_loading" && (
          <div className="flex flex-col items-center gap-5 w-full animate-in fade-in duration-300">
            <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-md bg-foreground/5 animate-pulse" />
            <div className="h-4 w-32 rounded bg-foreground/5 animate-pulse" />
            <div className="h-3 w-24 rounded bg-foreground/5 animate-pulse" />
            <div className="h-2 w-20 rounded bg-foreground/5 animate-pulse" />
          </div>
        )}

        {/* Clip */}
        {state.phase === "clip" && (
          <div className="w-full animate-in fade-in slide-in-from-bottom-2 duration-500">
            <ClipUI
              isPlaying={engine.isPlaying}
              isBuffering={engine.isBuffering}
              isNormalizing={engine.isNormalizing}
              isStalled={engine.isStalled}
              buffered={engine.buffered}
              progress={engine.progress}
              duration={state.currentClip?.duration ?? 0}
              canGoBack={state.previousClip !== null}
              onSkip={handleSkip}
              onBack={handleBack}
              onCommit={commit}
              onPauseToggle={handlePauseToggle}
              analyserNode={engine.analyserNode}
              clipGeneration={state.poolIndex}
              quick={state.quick}
              coverArt={state.currentClip?.song.coverArt}
              normalizationEnabled={engine.normalizationEnabled}
              onNormalizationToggle={() => engine.setNormalizationEnabled(!engine.normalizationEnabled)}
            />
          </div>
        )}

        {/* Album */}
        {state.phase === "album" && state.album && (
          <div className="w-full flex-1 min-h-0 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <AlbumUI
              album={state.album}
              currentTrackIndex={engine.albumTrackIndex}
              progress={engine.progress}
              position={engine.position}
              isPlaying={engine.isPlaying}
              isLoading={engine.isBuffering || engine.isStalled}
              buffered={engine.buffered}
              nextReady={engine.nextReady}
              onPauseToggle={handlePauseToggle}
              onNextTrack={engine.nextTrack}
              onPrevTrack={engine.previousTrack}
              onSelectTrack={engine.playAlbumTrack}
              onSeek={engine.seek}
              onAbandon={handleAbandon}
              annotations={state.annotations}
              onAnnotate={(songId, change) => dispatch({ type: "ANNOTATE", songId, change })}
              analyserNode={engine.analyserNode}
              normalizationEnabled={engine.normalizationEnabled}
              onNormalizationToggle={() => engine.setNormalizationEnabled(!engine.normalizationEnabled)}
            />
          </div>
        )}

        {/* Low pool indicator */}
        {state.phase === "clip" && (state.needsRefill || state.refillFailed) && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs tracking-widest uppercase text-muted-foreground">
            {state.refillFailed ? (
              <button
                onClick={() => dispatch({ type: "REFILL" })}
                className="min-h-11 px-4 whitespace-nowrap uppercase tracking-widest hover:text-foreground transition-colors"
              >
                couldn&apos;t load more · retry
              </button>
            ) : (
              <span className="animate-pulse">loading more...</span>
            )}
          </div>
        )}

        {/* Error */}
        {state.error && (
          <div className="text-center space-y-3 animate-in fade-in duration-300">
            <p className="text-sm text-destructive">{state.error}</p>
            <button
              onClick={retry}
              className="text-xs tracking-[0.2em] uppercase opacity-70 hover:opacity-100 transition-opacity"
            >
              retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
