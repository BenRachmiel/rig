"use client";

import { useEffect, useState } from "react";

/** The image is shrunk to this many pixels a side before averaging. */
const SAMPLE_PX = 8;

/** A fade from the average colour of a picture down the top of the nearest positioned, isolated parent. */
export function CoverWash({ src }: { src?: string | null }) {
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
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
      setTint({ src, color: `rgb(${sum.map((v) => Math.round((v * 4) / data.length)).join(" ")})` });
    };
    img.src = src;
    return () => { img.onload = null; };
  }, [src]);

  // Faint, so text stays readable over a pale cover in either theme
  return tint && tint.src === src ? (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80"
      style={{ background: `linear-gradient(color-mix(in srgb, ${tint.color} 35%, transparent), transparent)` }}
    />
  ) : null;
}
