"use client";

import { useRef, useEffect } from "react";
import type { Scope } from "@/lib/track-analyser";

const POINTS_PER_ROW = 200;
const CAPTURE_INTERVAL_MS = 100;
const LIFETIME_MS = 5000;
const SPAWN_Y_FRAC = 0.85;
const TRAVEL_FRAC = 0.8;
const AMPLITUDE = 24;
/** The single line has the space to itself: it swings by this share of the height, up to a limit. */
const SINGLE_SWING = 0.3;
const SINGLE_MAX_AMPLITUDE = 96;
const MAX_OPACITY = 0.5;
const GAUSSIAN_SIGMA = 0.22;

// Precomputed Gaussian envelope
const ENVELOPE = new Float32Array(POINTS_PER_ROW);
for (let i = 0; i < POINTS_PER_ROW; i++) {
  const x = i / (POINTS_PER_ROW - 1) - 0.5;
  ENVELOPE[i] = Math.exp(-(x * x) / (2 * GAUSSIAN_SIGMA * GAUSSIAN_SIGMA));
}

interface ThemeColors {
  fg: { r: number; g: number; b: number };
  bg: { r: number; g: number; b: number };
  lut: string[];
}

/** Parse a CSS color value to {r,g,b} via a temp canvas pixel read. */
function parseColorToRGB(colorValue: string): { r: number; g: number; b: number } {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = colorValue;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return { r, g, b };
}

/** Build the 256-entry opacity LUT for a given foreground color. */
function buildOpacityLUT(fg: { r: number; g: number; b: number }): string[] {
  const lut: string[] = [];
  for (let i = 0; i < 256; i++) {
    lut[i] = `rgba(${fg.r},${fg.g},${fg.b},${(i / 255).toFixed(3)})`;
  }
  return lut;
}

/** Read theme colors from CSS custom properties and build LUT. */
function readThemeColors(): ThemeColors {
  const style = getComputedStyle(document.documentElement);
  const fgVal = style.getPropertyValue("--foreground").trim();
  const bgVal = style.getPropertyValue("--background").trim();
  const fg = parseColorToRGB(fgVal || "oklch(0.985 0 0)");
  const bg = parseColorToRGB(bgVal || "oklch(0 0 0)");
  return { fg, bg, lut: buildOpacityLUT(fg) };
}

const STILL = new Float32Array(POINTS_PER_ROW);

interface Row {
  points: Float32Array;
  birth: number;
}

/** As long as the crossfade it accompanies. */
const FADE_DURATION_MS = 1500;
/** When the change was asked for. */
const QUICK_FADE_MS = 300;

interface OscilloscopeProps {
  analyserNode: Scope | null;
  isPlaying: boolean;
  generation?: number;
  /** Change generation without the long fade. */
  quick?: boolean;
  /** One live line across the middle, without the drifting history. */
  single?: boolean;
}

export function Oscilloscope({ analyserNode, isPlaying, generation, quick, single }: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  /** Starts the frame loop if it has gone idle. */
  const wakeRef = useRef(() => {});
  const analyserRef = useRef(analyserNode);
  const isPlayingRef = useRef(isPlaying);
  const generationRef = useRef(generation);
  const quickRef = useRef(quick);
  const timeBuf = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const rows = useRef<Row[]>([]);
  const rowHead = useRef(0);
  const lastCapture = useRef(0);
  const livePoints = useRef(new Float32Array(POINTS_PER_ROW));

  // Fade state: 0 = faded out, 1 = fully visible
  const fadeRef = useRef(1);
  const fadeTarget = useRef(1);
  const lastGen = useRef(generation);

  // Cached dimensions (updated via ResizeObserver, not per-frame)
  const dimsRef = useRef({ w: 0, h: 0, dpr: 1 });

  // Theme-aware colors (rebuilt on theme change)
  const colorsRef = useRef<ThemeColors | null>(null);

  // The frame loop reads these; restarting it on every change would lose the trace
  useEffect(() => {
    analyserRef.current = analyserNode;
    isPlayingRef.current = isPlaying;
    generationRef.current = generation;
    quickRef.current = quick;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Read initial theme colors
    colorsRef.current = readThemeColors();

    let lastFrameTime = 0;
    const wake = () => {
      if (rafRef.current !== null) return;
      lastFrameTime = performance.now(); // the time spent idle is not part of any fade
      rafRef.current = requestAnimationFrame(draw);
    };
    wakeRef.current = wake;

    // Watch for theme changes via MutationObserver on <html> class
    const observer = new MutationObserver(() => {
      colorsRef.current = readThemeColors();
      wake();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    // Cache dimensions via ResizeObserver instead of per-frame getBoundingClientRect
    const updateDims = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      dimsRef.current = { w: rect.width, h: rect.height, dpr };
      wake();
    };

    const ro = new ResizeObserver(updateDims);
    ro.observe(canvas);


    const draw = () => {
      rafRef.current = null;
      const analyser = analyserRef.current;
      const playing = isPlayingRef.current;
      const now = performance.now();
      const dt = now - lastFrameTime;
      lastFrameTime = now;

      const colors = colorsRef.current;
      if (!colors) return;
      const { fg, bg, lut } = colors;

      const opacityStr = (val: number): string =>
        lut[Math.min(255, Math.max(0, (val * 255) | 0))];

      const { w, h, dpr } = dimsRef.current;
      if (w === 0 || h === 0) return; // the ResizeObserver wakes it

      // Handle generation changes: fade out → clear → fade in
      if (lastGen.current !== undefined && lastGen.current !== generationRef.current) {
        lastGen.current = generationRef.current;
        fadeTarget.current = 0; // start fading out
      }

      // Animate fade toward target
      const fadeSpeed = dt / (quickRef.current ? QUICK_FADE_MS : FADE_DURATION_MS);
      if (fadeRef.current < fadeTarget.current) {
        fadeRef.current = Math.min(1, fadeRef.current + fadeSpeed);
      } else if (fadeRef.current > fadeTarget.current) {
        fadeRef.current = Math.max(0, fadeRef.current - fadeSpeed);
        // When fully faded out, clear rows and start fading back in
        if (fadeRef.current <= 0) {
          rows.current = [];
          rowHead.current = 0;
          fadeTarget.current = 1;
        }
      }

      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const spawnY = h * (single ? 0.5 : SPAWN_Y_FRAC);
      const amplitude = single ? Math.min(h * SINGLE_SWING, SINGLE_MAX_AMPLITUDE) : AMPLITUDE;
      const sliceW = w / (POINTS_PER_ROW - 1);
      let hasLive = false;

      // Sample analyser for the live line (every frame)
      if (analyser && playing) {
        const bufLen = analyser.fftSize;
        if (!timeBuf.current || timeBuf.current.length !== bufLen) {
          timeBuf.current = new Uint8Array(bufLen);
        }
        analyser.getByteTimeDomainData(timeBuf.current);
        const buf = timeBuf.current;

        // Zero-crossing trigger
        let triggerIndex = 0;
        const searchLimit = bufLen >> 1;
        for (let i = 1; i < searchLimit; i++) {
          if (buf[i - 1] < 128 && buf[i] >= 128) {
            triggerIndex = i;
            break;
          }
        }
        if (triggerIndex === 0) triggerIndex = bufLen >> 2;

        const available = Math.min(bufLen - triggerIndex, bufLen >> 1);
        const step = available / POINTS_PER_ROW;
        const live = livePoints.current;
        for (let i = 0; i < POINTS_PER_ROW; i++) {
          live[i] = (buf[triggerIndex + ((i * step) | 0)] - 128) / 128;
        }
        hasLive = true;

        // Capture row snapshots
        if (!single && now - lastCapture.current >= CAPTURE_INTERVAL_MS) {
          // Out of a field of still lines, rather than out of nothing
          if (rowHead.current >= rows.current.length) {
            for (let age = LIFETIME_MS; age > 0; age -= CAPTURE_INTERVAL_MS) rows.current.push({ points: STILL, birth: now - age });
            fadeRef.current = 0;
            fadeTarget.current = 1;
          }
          lastCapture.current = now;
          rows.current.push({ points: new Float32Array(live), birth: now });
        }
      }

      // Prune expired rows (advance head index instead of shift)
      const cutoff = now - LIFETIME_MS;
      const allRows = rows.current;
      const head = rowHead.current;
      let newHead = head;
      while (newHead < allRows.length && allRows[newHead].birth < cutoff) {
        newHead++;
      }
      // Compact periodically to avoid unbounded growth
      if (newHead > 100) {
        allRows.splice(0, newHead);
        newHead = 0;
      }
      rowHead.current = newHead;

      // Draw drifting rows (back-to-front: oldest first, newest last)
      const travel = h * TRAVEL_FRAC;
      const len = allRows.length;
      ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;

      for (let r = newHead; r < len; r++) {
        const { points, birth } = allRows[r];
        const age = (now - birth) / LIFETIME_MS;
        const opacity = MAX_OPACITY * (1 - age);

        // Skip rows that have faded below visible threshold
        if (opacity < 0.01) continue;

        const y = spawnY - age * travel;

        // Fill closed path to occlude older rows
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let i = 0; i < POINTS_PER_ROW; i++) {
          ctx.lineTo(i * sliceW, y - points[i] * ENVELOPE[i] * AMPLITUDE);
        }
        ctx.lineTo((POINTS_PER_ROW - 1) * sliceW, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.globalAlpha = fadeRef.current;
        ctx.fill();

        // Stroke waveform curve only (no closing edges)
        ctx.beginPath();
        for (let i = 0; i < POINTS_PER_ROW; i++) {
          const px = i * sliceW;
          const py = y - points[i] * ENVELOPE[i] * AMPLITUDE;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }

        ctx.strokeStyle = opacityStr(opacity);

        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Draw live line at spawn point
      if (hasLive) {
        const live = livePoints.current;
        // Fill closed path to occlude rows behind live line
        ctx.beginPath();
        ctx.moveTo(0, spawnY);
        for (let i = 0; i < POINTS_PER_ROW; i++) {
          ctx.lineTo(i * sliceW, spawnY - live[i] * ENVELOPE[i] * amplitude);
        }
        ctx.lineTo((POINTS_PER_ROW - 1) * sliceW, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.globalAlpha = fadeRef.current;
        ctx.fill();

        // Stroke live waveform curve only
        ctx.beginPath();
        for (let i = 0; i < POINTS_PER_ROW; i++) {
          const px = i * sliceW;
          const py = spawnY - live[i] * ENVELOPE[i] * amplitude;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }

        ctx.strokeStyle = opacityStr(MAX_OPACITY);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.globalAlpha = fadeRef.current;
        ctx.beginPath();
        ctx.moveTo(0, spawnY);
        ctx.lineTo(w, spawnY);
        ctx.strokeStyle = `rgba(${fg.r},${fg.g},${fg.b},0.1)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      // Paused with every row faded out: the flat line just drawn stays until something changes
      const settled = !playing && newHead >= len && fadeRef.current === fadeTarget.current;
      if (!settled) rafRef.current = requestAnimationFrame(draw);
    };

    updateDims();
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      ro.disconnect();
      observer.disconnect();
    };
  }, [single]);

  useEffect(() => wakeRef.current(), [analyserNode, isPlaying, generation]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full"
      style={{ display: "block" }}
    />
  );
}
