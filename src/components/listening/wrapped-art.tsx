"use client";

import { useState } from "react";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import { gradientFor, initialOf } from "./wrapped-helpers";

interface Props {
  albumId: string;
  /** Names the placeholder shown while the cover loads, and in place of one that is missing. */
  name: string;
  size?: number;
  className?: string;
}

/** Album artwork over a generated gradient, which stays if the cover fails to load. Fills its parent's box. */
export function CoverArt({ albumId, name, size = 256, className }: Props) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ background: gradientFor(name) }}>
      <span aria-hidden className="absolute inset-0 grid place-items-center text-3xl font-black text-white/70">
        {initialOf(name)}
      </span>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={reverbApi.coverArtUrl(albumId, size)}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </div>
  );
}
