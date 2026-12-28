"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** What a pixel without any colour counts for, against up to 255 more for one with. */
const GREY_WEIGHT = 16;
/** The image is shrunk to this many pixels a side before averaging. */
const SAMPLE_PX = 8;

/** The average colour of RGBA pixels, leaning to the colourful ones: a plain average turns to mud. */
export function tintOf(data: Uint8ClampedArray): string {
  const sum = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const rgb = data.subarray(i, i + 3);
    const weight = GREY_WEIGHT + Math.max(...rgb) - Math.min(...rgb);
    total += weight;
    for (let c = 0; c < 3; c++) sum[c] += rgb[c] * weight;
  }
  return `rgb(${sum.map((v) => Math.round(v / total)).join(" ")})`;
}

/** A fade from the colour of a picture down the top of the nearest positioned, isolated parent. */
export function CoverWash({ src, className = "h-[28rem]" }: { src?: string | null; className?: string }) {
  const [tint, setTint] = useState<{ src: string; color: string } | null>(null);

  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SAMPLE_PX;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(img, 0, 0, SAMPLE_PX, SAMPLE_PX);
      const { data } = context.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX);
      setTint({ src, color: tintOf(data) });
    };
    img.src = src;
    return () => { img.onload = null; };
  }, [src]);

  // Short of solid, so text stays readable over a pale cover in either theme
  return tint && tint.src === src ? (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-x-0 top-0 -z-10", className)}
      style={{ background: `linear-gradient(color-mix(in srgb, ${tint.color} 65%, transparent), transparent)` }}
    />
  ) : null;
}
