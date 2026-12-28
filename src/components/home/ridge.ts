import { RIDGE_PEAKS } from "./ridge-peaks";

export const RIDGE_WIDTH = 1000;
export const RIDGE_HEIGHT = 320;
export const RIDGE_ROWS = 32;
/** Headroom for the tallest peak of the top row. */
const TOP = 100;
const BOTTOM = 8;
const AMPLITUDE = 120;
/** How narrow the gaussian is that flattens the ends. */
const TAPER = 0.3;

const levels = RIDGE_PEAKS.map((row) => Array.from(row, (c) => parseInt(c, 36) / 35));
const taper = levels[0].map((_, i) => Math.exp(-(((i / (levels[0].length - 1) - 0.5) / TAPER) ** 2)));

/**
 * The outline of row `row` (0 at the back), `drift` rows into the recording: between two recorded
 * rows it is a blend of both, so that the terrain moves without jumping.
 */
export function ridgePath(row: number, drift: number): string {
  const at = row * (levels.length / RIDGE_ROWS) + drift;
  const from = levels[Math.floor(at) % levels.length];
  const to = levels[(Math.floor(at) + 1) % levels.length];
  const blend = at % 1;
  const base = TOP + (row * (RIDGE_HEIGHT - TOP - BOTTOM)) / (RIDGE_ROWS - 1);
  const points = from.map((v, i) => {
    const x = (i * RIDGE_WIDTH) / (from.length - 1);
    const y = base - (v + (to[i] - v) * blend) * taper[i] * AMPLITUDE;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `M${points.join("L")}`;
}
