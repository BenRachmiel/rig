"use client";

import { use, useState } from "react";
import { cn } from "@/lib/utils";
import { Artwork } from "./artwork";
import { initialOf } from "./wrapped-helpers";

interface Props extends React.ComponentProps<"div"> {
  albumId: string;
  /** Names the placeholder shown while the cover loads, and in place of one that is missing. */
  name: string;
  size?: number;
  className?: string;
}

/** Album artwork over a grey tile with an initial, which stays if the cover fails to load. Fills its parent's box. */
export function CoverArt({ albumId, name, size = 256, className, ...props }: Props) {
  const [failed, setFailed] = useState(false);
  const src = use(Artwork).coverUrl(albumId, size);
  return (
    <div {...props} className={cn("relative overflow-hidden bg-neutral-800", className)}>
      <span aria-hidden className="absolute inset-0 grid place-items-center text-3xl font-black text-white/70">
        {initialOf(name)}
      </span>
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </div>
  );
}
