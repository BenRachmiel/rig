import type { StructuredLyric } from "@/types/api";

/** Index of the line being sung at `ms`: the latest start not after it, or -1. */
export function activeLineIndex(lines: StructuredLyric["line"], ms: number): number {
  let active = -1;
  let latest = -Infinity;
  lines.forEach(({ start }, i) => {
    if (start !== undefined && start <= ms && start >= latest) {
      active = i;
      latest = start;
    }
  });
  return active;
}

/** What to show at `ms`: the line being sung (held through blank ones) and the one after. */
export function lyricWindow(lines: StructuredLyric["line"], ms: number) {
  const index = activeLineIndex(lines, ms);
  const text = (l?: StructuredLyric["line"][number]) => l?.value.trim() ?? "";
  return {
    index,
    current: text(lines.slice(0, index + 1).findLast(text)),
    next: text(lines.slice(index + 1).find(text)),
  };
}

/**
 * The line to keep on screen at `active`: the latest line with words at or before it, so an
 * instrumental gap (an empty line) holds the view on the line just sung. -1 before the first one.
 */
export function followIndex(lines: StructuredLyric["line"], active: number): number {
  for (let i = Math.min(active, lines.length - 1); i >= 0; i--) {
    if (lines[i].value.trim()) return i;
  }
  return -1;
}

const LRC_TIMES = /^\s*((?:\[\d+:\d+(?:\.\d+)?\]\s*)+)(.*)$/;

/** The timed lines of LRC text, in order. A line sung twice may carry two times. */
export function parseLrc(text: string): { start: number; value: string }[] {
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = LRC_TIMES.exec(line);
      if (!match) return [];
      return [...match[1].matchAll(/\[(\d+):([\d.]+)\]/g)].map(([, min, sec]) => ({
        start: Math.round((Number(min) * 60 + Number(sec)) * 1000),
        value: match[2].trim(),
      }));
    })
    .sort((a, b) => a.start - b.start);
}

/** The whole lyrics of a track without words. preamp counts it as having nothing missing. */
export const INSTRUMENTAL = "[Instrumental]";
const LRC_LINE = /^\s*\[\d+:\d+/m;

export type LyricsInFile = "synced" | "plain" | "instrumental" | null;

/** What a file has already, from the lyrics music-metadata read. It omits `syncText` from plain ones. */
export function lyricsInFile(lyrics: { text?: string; syncText?: unknown[] }[] = []): LyricsInFile {
  if (lyrics.some((l) => l.syncText?.length || LRC_LINE.test(l.text ?? ""))) return "synced";
  const words = lyrics.flatMap((l) => l.text?.trim() || []);
  if (!words.length) return null;
  return words.every((w) => w.toLowerCase() === INSTRUMENTAL.toLowerCase()) ? "instrumental" : "plain";
}
