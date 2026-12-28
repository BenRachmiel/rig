"use client";

import { useRef, useEffect } from "react";
import type { Scope } from "@/lib/track-analyser";

const SMOOTHING = 0.85;
const DECAY = 0.92;
const BIN_COUNT = 1024;

/** Drives --rv-energy on the element. Settles to 0 and stops while nothing plays. */
export function useAudioReactivity(analyserNode: Scope | null, isPlaying: boolean) {
  const targetRef = useRef<HTMLDivElement>(null);
  const bufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const smoothed = useRef({ energy: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    function tick() {
      const el = targetRef.current;
      if (!el) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const s = smoothed.current;

      if (!analyserNode || !isPlaying) {
        s.energy *= DECAY;

        if (s.energy > 0.001) {
          writeProps(el, s);
          rafRef.current = requestAnimationFrame(tick);
        } else {
          el.style.cssText = "--rv-energy:0;";
          rafRef.current = null;
        }
        return;
      }

      if (!bufferRef.current) {
        bufferRef.current = new Uint8Array(BIN_COUNT);
      }

      const buf = bufferRef.current;
      analyserNode.getByteFrequencyData(buf);

      let sqSum = 0;
      for (let i = 0; i < BIN_COUNT; i++) {
        const v = buf[i] / 255;
        sqSum += v * v;
      }

      s.energy = s.energy * SMOOTHING + Math.sqrt(sqSum / BIN_COUNT) * (1 - SMOOTHING);

      writeProps(el, s);
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [analyserNode, isPlaying]);

  return targetRef;
}

function writeProps(
  el: HTMLDivElement,
  s: { energy: number },
) {
  el.style.cssText = `--rv-energy:${s.energy.toFixed(3)};`;
}
