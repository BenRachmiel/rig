"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minimize2 } from "lucide-react";
import type { SwipeableHandlers } from "react-swipeable";
import { SongContextMenu } from "@/components/library/song-menu";
import { useAudioReactivity } from "@/hooks/use-audio-reactivity";
import { activeLineIndex } from "@/lib/lyrics";
import type { Scope } from "@/lib/track-analyser";
import { menuOpen } from "@/lib/menu-open";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import type { SongID3 } from "@/types/api";
import { ViewToggle } from "./stage";
import { ScrollLyrics, useLyrics } from "./synced-lyrics";

const CONTROLS_MS = 3000;
const FADE = "transition-opacity duration-500";

interface ImmersiveProps {
  song: SongID3;
  position: number;
  isPlaying: boolean;
  analyserNode: Scope | null;
  /** The visualiser. */
  stage: React.ReactNode;
  /** Shown while asked for. */
  controls: React.ReactNode;
  /** Handlers for swipes, from where touches bubble: not through a portal. */
  swipe: SwipeableHandlers;
  onSeek: (time: number) => void;
  onPlay: () => void;
  onClose: () => void;
}

/** The song over the whole screen: its synced lyrics in front of the visualiser, or that alone. */
export function Immersive({ song, position, isPlaying, analyserNode, stage, controls, swipe, onSeek, onPlay, onClose }: ImmersiveProps) {
  const glow = useAudioReactivity(analyserNode, isPlaying);
  const { shown, show, hold, hide } = useControls();
  const view = useSettingsStore((s) => s.reverbView);
  const lyrics = useLyrics(song.id);
  const lines = lyrics?.synced ? lyrics.line : null;
  const close = useEffectEvent(onClose);
  useFullscreen(onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !menuOpen()) close();
      else show();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);

  const fading = cn(FADE, !shown && "pointer-events-none opacity-0");

  return createPortal(
    <div
      ref={glow}
      role="region"
      aria-label="Immersive player"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        if (e.buttons || (e.target as Element).closest("[data-controls]")) hold();
        else show();
      }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse" && shown) show(); }}
      // Not put away under a finger that seeks
      onPointerDownCapture={() => { if (shown) hold(); }}
      onPointerUpCapture={() => { if (shown) show(); }}
      onPointerCancelCapture={() => { if (shown) show(); }}
      // The first tap only brings the controls: it is not meant for the lyric it happens to land on
      onClickCapture={(e) => {
        if (!shown) e.stopPropagation();
        show();
      }}
      onClick={(e) => {
        if (!(e.target as Element).closest("button, a, [role=slider]")) hide();
      }}
      className={cn("fixed inset-0 z-40 touch-pinch-zoom overflow-hidden bg-background text-foreground animate-in fade-in duration-500", !shown && "cursor-none")}
    >
      <div {...swipe} className="absolute inset-0">
      <div
        inert
        className={cn(
          "absolute inset-x-0 transition-opacity duration-1000",
          // Covers are square, the traces fill whatever they get
          view === "scope" || view === "wave" ? "inset-y-0" : "top-1/2 h-[min(60dvh,90vw)] -translate-y-1/2",
          lines && "opacity-25",
        )}
      >
        {stage}
      </div>
      <div data-controls className="absolute inset-x-0 top-0 z-10 flex items-start gap-2 bg-gradient-to-b from-background to-transparent p-4 pb-8">
        <SongContextMenu title={song.title} songs={async () => [song]} play={onPlay}>
          <div className="min-w-0 flex-1 text-xs text-muted-foreground">
            <p className="truncate text-sm text-foreground">{song.title}</p>
            <p className="truncate">{song.artist} · {song.album}</p>
          </div>
        </SongContextMenu>
        <div className={cn("flex shrink-0", fading)}>
          <div className="relative size-12"><ViewToggle /></div>
          <button onClick={onClose} aria-label="Leave immersive mode" title="Leave immersive mode" className="mt-1 flex size-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground">
            <Minimize2 className="size-4" />
          </button>
        </div>
      </div>
      <div data-controls className={cn("absolute inset-x-0 bottom-0 z-10 flex justify-center bg-gradient-to-t from-background from-75% to-transparent px-6 pt-14 pb-6", fading)}>
        <div className="flex w-full max-w-md flex-col items-center gap-3">{controls}</div>
      </div>
      {/* Last, so that the Tab key reaches the controls before every line of the song */}
      {lines && (
        <div
          className={cn(
            "absolute inset-x-0 top-16 bottom-0 mx-auto flex max-w-5xl px-6 animate-in fade-in duration-1000 transition-transform",
            // On a phone on its side the controls would cover the sung line
            shown && "[@media(max-height:500px)]:-translate-y-[22dvh]",
          )}
        >
          <ScrollLyrics
            large
            swipeable
            className="text-3xl sm:text-4xl lg:text-5xl"
            key={song.id}
            lines={lines}
            active={activeLineIndex(lines, Math.round(position * 1000))}
            onSeek={onSeek}
          />
        </div>
      )}
      </div>
    </div>,
    document.body,
  );
}

/** Shown when asked for, and gone again after a while of nothing. */
function useControls() {
  const [shown, setShown] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback(() => {
    setShown(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(false), CONTROLS_MS);
  }, []);
  /** Until `show` or `hide`. */
  const hold = () => {
    clearTimeout(timer.current);
    setShown(true);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setShown(false);
  };
  useEffect(() => {
    timer.current = setTimeout(() => setShown(false), CONTROLS_MS);
    return () => clearTimeout(timer.current);
  }, []);
  return { shown, show, hold, hide };
}

/** The browser's own bars go too, where it can do that (an iPhone cannot). Leaving that leaves all of it. */
function useFullscreen(onLeave: () => void) {
  const leave = useEffectEvent(onLeave);
  useEffect(() => {
    let open = true;
    const exit = () => document.exitFullscreen().catch((e) => console.warn("still full screen", e));
    // Not at once: in development React runs this twice, and leaving the first would close the second
    const request = setTimeout(() => document.documentElement.requestFullscreen?.().then(
      () => { if (!open) exit(); },
      // Refused after a reload, which is no tap: the page is covered all the same
      (e) => console.warn("not full screen", e),
    ));
    const onChange = () => { if (!document.fullscreenElement) leave(); };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      open = false;
      clearTimeout(request);
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) exit();
    };
  }, []);
}
