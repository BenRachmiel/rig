"use client";

import { useEffect, useState } from "react";
import { lyricWindow } from "@/lib/lyrics";
import { reverbApi } from "@/lib/reverb-api";
import type { StructuredLyric } from "@/types/api";

interface SyncedLyricsProps {
  songId: string;
  /** Playback position in seconds, from the audio element. */
  position: number;
}

// All three: react-swipeable acts on a move even when it never saw the start
const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend"] as const;

/** Keeps the drawer's swipe gestures from swallowing a scroll that starts here. */
function keepTouches(el: HTMLElement | null) {
  const stop = (e: Event) => e.stopPropagation();
  TOUCH_EVENTS.forEach((type) => el?.addEventListener(type, stop, { passive: true }));
  return () => TOUCH_EVENTS.forEach((type) => el?.removeEventListener(type, stop));
}

/** Mount with `key={songId}`, so one song's lyrics never render against another's position. */
export function SyncedLyrics({ songId, position }: SyncedLyricsProps) {
  // undefined while loading, null when there are none
  const [lyrics, setLyrics] = useState<StructuredLyric | null | undefined>(undefined);

  useEffect(() => {
    let stale = false;
    reverbApi
      .getLyrics(songId)
      .then((all) => {
        if (!stale) setLyrics(all.find((l) => l.synced) ?? all.find((l) => !l.synced) ?? null);
      })
      .catch(() => { if (!stale) setLyrics(null); });
    return () => { stale = true; };
  }, [songId]);

  const shown = lyrics?.synced ? lyricWindow(lyrics.line, position * 1000) : null;

  return (
    <div className="flex-1 min-h-0 w-full px-2 py-4 flex flex-col items-center justify-center">
      {lyrics === undefined && (
        <div className="flex items-center justify-center py-8">
          <div className="size-1 rounded-full bg-foreground/20 animate-pulse" />
        </div>
      )}
      {shown ? (
        <div className="w-full text-center space-y-3 break-words">
          <p
            key={shown.index}
            className="text-sm text-foreground/90 animate-in fade-in duration-150"
          >
            {shown.current || "\u00A0"}
          </p>
          <p
            key={`next-${shown.index}`}
            className="text-xs text-foreground/30 animate-in fade-in duration-150"
          >
            {shown.next || "\u00A0"}
          </p>
        </div>
      ) : (
        lyrics && (
          <div ref={keepTouches} className="w-full min-h-0 overflow-y-auto overscroll-contain space-y-3 break-words">
            {lyrics.line.map((line, i) => {
              if (!line.value.trim()) return <div key={i} className="h-4" />;
              return (
                <div key={i} className="text-sm text-center text-foreground/50">
                  {line.value}
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
