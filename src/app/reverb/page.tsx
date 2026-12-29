"use client";

import { Suspense, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useAudioReactivity } from "@/hooks/use-audio-reactivity";
import { ClipUI } from "@/components/reverb/clip-ui";
import { AlbumUI } from "@/components/reverb/album-ui";
import { ViewToggle } from "@/components/reverb/stage";
import { useNavStore } from "@/stores/nav-store";

const IMMERSIVE_PARAM = "immersive";

/** Immersive mode, kept in the address so that going back leaves it. */
function useImmersive(possible: boolean) {
  const wanted = useSearchParams().has(IMMERSIVE_PARAM);
  // Going back takes a moment, in which the address is still the old one
  const leaving = useRef(false);
  useEffect(() => { leaving.current = false; }, [wanted]);
  const setImmersive = useCallback((on: boolean) => {
    if (leaving.current || on === new URLSearchParams(window.location.search).has(IMMERSIVE_PARAM)) return;
    if (on) window.history.pushState({ immersive: true }, "", `?${IMMERSIVE_PARAM}`);
    else if (window.history.state?.immersive) {
      leaving.current = true;
      window.history.back();
    }
    else window.history.replaceState(null, "", window.location.pathname);
  }, []);
  // With nothing on, not left waiting for the next album
  useEffect(() => {
    if (wanted && !possible) setImmersive(false);
  }, [wanted, possible, setImmersive]);
  return [wanted && possible, setImmersive] as const;
}

export default function ReverbPage() {
  return <Suspense><Reverb /></Suspense>;
}

function Reverb() {
  const engine = usePlayback();
  const { state, dispatch, commit, retry, unqueue, move } = useReverbSession();
  const [immersive, setImmersive] = useImmersive(state.phase === "album");
  const router = useRouter();
  const handlePutAway = useCallback(() => {
    const { playerOpened, playerOpen } = useNavStore.getState();
    if (!playerOpened) {
      router.push("/");
      return;
    }
    playerOpen(false);
    router.back();
  }, [router]);
  const reactivityRef = useAudioReactivity(engine.analyserNode, engine.isPlaying);

  const handlePauseToggle = useCallback(() => {
    if (engine.wantsPlay) engine.pause();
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

        {/* Album */}
        {state.phase === "album" && (
          <div className="w-full flex-1 min-h-0 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <AlbumUI
              queue={state.queue}
              currentTrackIndex={state.albumTrackIndex}
              progress={engine.progress}
              position={engine.position}
              isPlaying={engine.wantsPlay}
              isLoading={engine.isBuffering || engine.isStalled}
              buffered={engine.buffered}
              nextReady={engine.nextReady}
              onPauseToggle={handlePauseToggle}
              onNextTrack={engine.nextTrack}
              onPrevTrack={engine.previousTrack}
              onSelectTrack={engine.playAlbumTrack}
              onRemove={unqueue}
              onMove={move}
              onSeek={engine.seek}
              onAbandon={handleAbandon}
              immersive={immersive}
              onImmersive={setImmersive}
              onPutAway={handlePutAway}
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
