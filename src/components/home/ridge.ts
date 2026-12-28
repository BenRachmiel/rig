import { RIDGE_PEAKS } from "./ridge-peaks";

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
 * The heights along row `row` (0 at the back), `drift` rows into the recording: between two
 * recorded rows it is a blend of both, so that the terrain moves without jumping.
 */
export function ridgeLine(row: number, drift: number): number[] {
  const at = row * (levels.length / RIDGE_ROWS) + drift;
  const from = levels[Math.floor(at) % levels.length];
  const to = levels[(Math.floor(at) + 1) % levels.length];
  const blend = at % 1;
  const base = TOP + (row * (RIDGE_HEIGHT - TOP - BOTTOM)) / (RIDGE_ROWS - 1);
  return from.map((v, i) => base - (v + (to[i] - v) * blend) * taper[i] * AMPLITUDE);
}

const OPACITY = Array.from({ length: RIDGE_ROWS }, (_, row) => 0.14 + 0.6 * (row / RIDGE_ROWS) ** 1.2);

/** Draw the rows back to front, white on black: the light theme inverts the canvas. */
export function drawRidge(ctx: CanvasRenderingContext2D, drift: number, lineWidth: number) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  // Filled with the page colour, so that a line hides what is behind it
  ctx.fillStyle = "#000";
  OPACITY.forEach((opacity, row) => {
    const line = ridgeLine(row, drift);
    ctx.beginPath();
    line.forEach((y, i) => ctx.lineTo((i * width) / (line.length - 1), (y * height) / RIDGE_HEIGHT));
    ctx.fill();
    ctx.strokeStyle = `rgb(255 255 255 / ${opacity})`;
    ctx.stroke();
  });
}
