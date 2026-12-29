"use client";

import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { keepTouches } from "@/lib/keep-touches";
import { activeLineIndex, followIndex, lyricWindow } from "@/lib/lyrics";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useSettingsStore, type LyricsView } from "@/stores/settings-store";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import type { StructuredLyric } from "@/types/api";

interface SyncedLyricsProps {
  songId: string;
  /** Playback position in seconds, from the audio element. */
  position: number;
  /** Takes seconds. */
  onSeek: (time: number) => void;
  /** Instead of the listener's setting. */
  view?: LyricsView;
  /** Opened on purpose, so say when there are none. */
  asked?: boolean;
}

/** Side-by-side needs room; phones get the scrolling drawer instead. */

export function useLyricsView(): LyricsView {
  const view = useSettingsStore((s) => s.lyricsView);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  return view === "side" && !desktop ? "scroll" : view;
}

/** A song's lyrics, synced ones first: undefined while loading, null when there are none. */
export function useLyrics(songId: string) {
  // With whose they are, so that one song's never show for the next
  const [found, setFound] = useState<{ songId: string; lyrics: StructuredLyric | null }>();

  useEffect(() => {
    let stale = false;
    const setLyrics = (lyrics: StructuredLyric | null) => setFound({ songId, lyrics });
    reverbApi
      .getLyrics(songId)
      .then((all) => {
        if (!stale) setLyrics(all.find((l) => l.synced) ?? all.find((l) => !l.synced) ?? null);
      })
      .catch(() => { if (!stale) setLyrics(null); });
    return () => { stale = true; };
  }, [songId]);

  return found?.songId === songId ? found.lyrics : undefined;
}

/** Mount with `key={songId}`, so one song's lyrics never render against another's position. */
export function SyncedLyrics({ songId, position, onSeek, view: given, asked = !!given }: SyncedLyricsProps) {
  const lyrics = useLyrics(songId);
  const chosen = useLyricsView();
  const view = given ?? chosen;
  // Rounded: seeking to a line's start, in seconds, can come back a fraction of a millisecond short of it
  const ms = Math.round(position * 1000);
  const shown = lyrics?.synced ? lyricWindow(lyrics.line, ms) : null;

  if (view === "off") return null;

  return (
    <div className="flex-1 min-h-0 w-full px-2 py-4 flex flex-col items-center justify-center">
      {lyrics === undefined && (
        <div className="flex items-center justify-center py-8">
          <div className="size-1 rounded-full bg-foreground/20 animate-pulse" />
        </div>
      )}
      {lyrics === null && asked && <p data-no-lyrics className="text-sm text-muted-foreground">No lyrics for this track</p>}
      {shown && lyrics && (view === "scroll" || view === "side") ? (
        <ScrollLyrics
          lines={lyrics.line}
          active={activeLineIndex(lyrics.line, ms)}
          large={view === "side"}
          onSeek={onSeek}
        />
      ) : shown && view === "focus" ? (
        <AnimatePresence mode="wait">
          <motion.p
            key={shown.index}
            initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="text-xl sm:text-2xl font-light text-center text-foreground/90 break-words px-4"
          >
            {shown.current ? <SeekLine line={shown.current} onSeek={onSeek} /> : "\u00A0"}
          </motion.p>
        </AnimatePresence>
      ) : shown ? (
        <div className="w-full text-center space-y-3 break-words">
          <p
            key={shown.index}
            className="text-sm text-foreground/90 animate-in fade-in duration-150"
          >
            {shown.current ? <SeekLine line={shown.current} onSeek={onSeek} /> : "\u00A0"}
          </p>
          <p
            key={`next-${shown.index}`}
            className="text-xs text-muted-foreground animate-in fade-in duration-150"
          >
            {shown.next ? <SeekLine line={shown.next} onSeek={onSeek} /> : "\u00A0"}
          </p>
        </div>
      ) : (
        lyrics && (
          <div ref={keepTouches} className="w-full min-h-0 overflow-y-auto overscroll-contain space-y-3 break-words">
            {lyrics.line.map((line, i) => {
              if (!line.value.trim()) return <div key={i} className="h-4" />;
              return (
                <div key={i} className="text-sm text-center text-muted-foreground">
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

/** A line's words, as a button that plays from them when the line is timed. */
function SeekLine({ line: { start, value }, onSeek }: { line: StructuredLyric["line"][number]; onSeek: (time: number) => void }) {
  if (start === undefined) return value;
  return (
    <button
      type="button"
      onClick={() => onSeek(start / 1000)}
      className="w-full [text-align:inherit] rounded-sm cursor-pointer transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      {value}
    </button>
  );
}

interface ScrollLyricsProps {
  onSeek: (time: number) => void;
  lines: StructuredLyric["line"];
  active: number;
  large?: boolean;
  /** Leaves sideways swipes to what is around it. */
  swipeable?: boolean;
  /** Of the lines, over their usual look. */
  className?: string;
}

/**
 * Every line in view, the sung one lit and centred, the rest receding by distance.
 * Memoized: the position above it changes many times a second, the sung line every few.
 */
export const ScrollLyrics = memo(function ScrollLyrics({ lines, active, large, swipeable, className, onSeek }: ScrollLyricsProps) {
  const box = useRef<HTMLDivElement>(null);
  // Through an instrumental gap, stay on the line just sung rather than jumping away
  const followed = followIndex(lines, active);

  useEffect(() => {
    // Found by attribute each time: motion keeps the `ref` an element had when it mounted, so a ref
    // handed to whichever line is active never reaches the later ones and the view stopped following.
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${followed}"]`);
    box.current?.scrollTo({
      top: el ? el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2 : 0,
      behavior: "smooth",
    });
  }, [followed]);

  return (
    <div
      ref={(el) => { box.current = el; return swipeable ? undefined : keepTouches(el); }}
      className={cn("relative w-full flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-none py-[20%] [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)]", swipeable && "touch-pan-y")}
    >
      {/* The side padding is room for the sung line to grow into, so it follows the scale below */}
      <div className={large ? "space-y-6 text-left break-words pl-2 pr-[5%]" : "space-y-4 text-center break-words px-[4%]"}>
        {lines.map((line, i) =>
          line.value.trim() ? (
            <motion.div
              key={i}
              data-line={i}
              animate={{
                opacity: i === active ? 1 : Math.max(0.4, 0.7 - Math.abs(i - active) * 0.1),
                scale: i === active ? (large ? 1.04 : 1.06) : 1,
              }}
              style={{ transformOrigin: large ? "left center" : "center" }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              // Over the receding opacity that motion sets inline
              className={cn("hover:opacity-100! has-focus-visible:opacity-100!", large ? "text-2xl font-semibold text-foreground" : "text-sm text-foreground", className)}
            >
              <SeekLine line={line} onSeek={onSeek} />
            </motion.div>
          ) : (
            <div key={i} className="h-3" />
          ),
        )}
      </div>
    </div>
  );
});
