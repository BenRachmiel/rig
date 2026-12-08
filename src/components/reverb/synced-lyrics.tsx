"use client";

import { useEffect, useState } from "react";
import { activeLineIndex } from "@/lib/lyrics";
import { reverbApi } from "@/lib/reverb-api";
import type { StructuredLyric } from "@/types/api";

interface SyncedLyricsProps {
  songId: string;
  /** Playback position in seconds, from the audio element. */
  position: number;
}

export function SyncedLyrics({ songId, position }: SyncedLyricsProps) {
  const [lyrics, setLyrics] = useState<StructuredLyric | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let stale = false;
    setLyrics(null);
    setLoading(true);

    reverbApi
      .getLyrics(songId)
      .then((all) => {
        if (stale) return;
        const synced = all.find((l) => l.synced);
        const unsynced = all.find((l) => !l.synced);
        setLyrics(synced ?? unsynced ?? null);
      })
      .catch(() => { if (!stale) setLyrics(null); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [songId]);

  const activeIndex = lyrics?.synced ? activeLineIndex(lyrics.line, position * 1000) : -1;

  // Active line text (skip empty lines, show next non-empty)
  let activeLine = "";
  let nextLine = "";
  if (lyrics?.synced && activeIndex >= 0) {
    activeLine = lyrics.line[activeIndex].value.trim();
    // If current line is empty (instrumental break), skip it
    if (!activeLine) {
      for (let i = activeIndex - 1; i >= 0; i--) {
        const v = lyrics.line[i].value.trim();
        if (v) { activeLine = v; break; }
      }
    }
    // Find next non-empty line for preview
    for (let i = activeIndex + 1; i < lyrics.line.length; i++) {
      const v = lyrics.line[i].value.trim();
      if (v) { nextLine = v; break; }
    }
  }

  return (
    <div className="flex-1 min-h-0 px-2 py-4 flex flex-col items-center justify-center">
      {loading && (
        <div className="flex items-center justify-center py-8">
          <div className="size-1 rounded-full bg-foreground/20 animate-pulse" />
        </div>
      )}
      {!loading && lyrics && lyrics.line.length > 0 && (
        lyrics.synced ? (
          <div className="text-center space-y-3">
            <p
              key={activeIndex}
              className="text-sm text-foreground/90 animate-in fade-in duration-150"
            >
              {activeLine || "\u00A0"}
            </p>
            <p
              key={`next-${activeIndex}`}
              className="text-xs text-foreground/30 animate-in fade-in duration-150"
            >
              {nextLine || "\u00A0"}
            </p>
          </div>
        ) : (
          <div className="overflow-y-auto max-h-full space-y-3">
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
