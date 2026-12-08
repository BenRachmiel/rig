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
