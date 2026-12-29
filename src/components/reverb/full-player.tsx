"use client";

import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import type { QueueItem } from "@/app/reverb/reducer";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useAudioReactivity } from "@/hooks/use-audio-reactivity";
import { useFullPlayer } from "@/hooks/use-full-player";
import { useNavStore } from "@/stores/nav-store";
import { AlbumUI } from "./album-ui";

/** Where it rises from and settles to: about where the controls are. */
const DOWN = "85%";
const MOVE = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const;

/** What is on, over whichever page is open. That page stays as it is underneath. */
export function FullPlayer() {
  const { state, toClips } = useReverbSession();
  const { isOpen, close, immersive, setImmersive } = useFullPlayer();
  const router = useRouter();
  const onReverb = usePathname().startsWith("/reverb");
  const possible = state.phase === "album";

  // Clips are heard on the Reverb page only, so not before being there
  const clipsWanted = useRef(false);
  const leaveForClips = () => {
    if (onReverb) return toClips();
    clipsWanted.current = true;
    router.replace("/reverb");
  };
  useEffect(() => {
    if (!onReverb || !clipsWanted.current) return;
    clipsWanted.current = false;
    toClips();
  }, [onReverb, toClips]);

  // With nothing on, not left waiting for the next album. One at a time: each is a step back
  useEffect(() => {
    if (possible) return;
    if (immersive) setImmersive(false);
    else if (isOpen) close();
  }, [possible, isOpen, immersive, setImmersive, close]);

  return (
    <>
      <Suspense><Address /></Suspense>
      {/* While it leaves it shows what was on last */}
      <AnimatePresence>{isOpen && possible && <Layer key="player" queue={state.queue} current={state.albumTrackIndex} onAbandon={leaveForClips} />}</AnimatePresence>
    </>
  );
}

/** Tells the rest what the address says. Read here only: reading it costs what does so its rendering on the server. */
function Address() {
  const params = useSearchParams();
  const player = params.has("player");
  const immersive = params.has("immersive");
  useLayoutEffect(() => useNavStore.getState().showLayers({ player, immersive }), [player, immersive]);
  return null;
}

interface LayerProps {
  queue: QueueItem[];
  current: number;
  onAbandon: () => void;
}

function Layer({ queue, current, onAbandon }: LayerProps) {
  const engine = usePlayback();
  const { close, immersive, setImmersive } = useFullPlayer();
  const reactive = useAudioReactivity(engine.analyserNode, engine.isPlaying);
  const pulled = useMotionValue<string | number>(0);
  const still = useReducedMotion();
  const away = still ? { opacity: 0 } : { opacity: 0, y: DOWN };

  // For the keyboard and those who listen to the page
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    layer.current?.focus({ preventScroll: true });
    return () => { if (before instanceof HTMLElement) before.focus({ preventScroll: true }); };
  }, []);

  return (
    <motion.div
      ref={layer}
      role="region"
      aria-label="Full player"
      tabIndex={-1}
      style={{ y: pulled }}
      initial={away}
      animate={{ opacity: 1, y: 0 }}
      exit={away}
      transition={MOVE}
      className="fixed inset-0 z-40 touch-pinch-zoom overflow-hidden bg-background text-foreground outline-none"
    >
      <div
        ref={reactive}
        onClick={(e) => {
          // A clicked button (detail counts pointer clicks) keeps focus, and Space would press it again instead of pausing
          if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
        }}
        className="size-full"
      >
        <AlbumUI
          queue={queue}
          currentTrackIndex={current}
          immersive={immersive}
          onImmersive={setImmersive}
          pulled={pulled}
          onClose={close}
          onAbandon={onAbandon}
        />
      </div>
    </motion.div>
  );
}
