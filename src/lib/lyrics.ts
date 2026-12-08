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
