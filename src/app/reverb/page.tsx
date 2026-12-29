"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useAudioReactivity } from "@/hooks/use-audio-reactivity";
import { ClipUI } from "@/components/reverb/clip-ui";
import { ViewToggle } from "@/components/reverb/stage";
import { useFullPlayer } from "@/hooks/use-full-player";

/** Anonymous clips, to listen without knowing. What is chosen from them plays in the full player, over this. */
export default function ReverbPage() {
  const engine = usePlayback();
  const { state, dispatch, commit, retry, toClips } = useReverbSession();
  const { open } = useFullPlayer();
  const reactivityRef = useAudioReactivity(engine.analyserNode, engine.isPlaying);

  const handlePauseToggle = useCallback(() => {
    if (engine.wantsPlay) engine.pause();
    else engine.resume();
  }, [engine]);

  const handleSkip = useCallback(() => dispatch({ type: "SKIP", manual: true }), [dispatch]);
  const handleBack = useCallback(() => dispatch({ type: "BACK" }), [dispatch]);

  const albumOn = state.phase === "album";
  // An album that starts here was chosen here, unlike one that was on already
  const wasOn = useRef(albumOn);
  useEffect(() => {
    if (albumOn && !wasOn.current) open();
    wasOn.current = albumOn;
  }, [albumOn, open]);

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
        {/* Nothing going on here, though an album may be on */}
        {(albumOn || (state.phase === "idle" && !state.error)) && (
          <div className="flex flex-col items-center gap-4 animate-in fade-in duration-500">
            <span className="text-sm font-light tracking-[0.3em] uppercase text-muted-foreground">
              reverb
            </span>
            <div className="w-12 h-px bg-foreground/20" />
            <button
              onClick={albumOn ? toClips : () => dispatch({ type: "RESTART" })}
              className="px-6 py-3 text-xs tracking-[0.2em] uppercase text-muted-foreground hover:text-foreground transition-colors"
            >
              {albumOn && state.pool.length ? "back to clips" : "begin"}
            </button>
            {albumOn && <p className="max-w-64 text-center text-xs text-balance text-muted-foreground">Clips take the place of what is on, and of its queue</p>}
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
              isPlaying={engine.wantsPlay}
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
