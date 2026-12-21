"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * An image that pulses a skeleton until its bytes arrive, then fades in.
 * Fills its parent, which must be `relative`. Renders nothing visible if the image fails.
 */
export function FadeImage({ className, alt = "", ...props }: React.ComponentProps<"img">) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  return (
    <>
      {state === "loading" && <Skeleton className="absolute inset-0 rounded-none" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt={alt}
        {...props}
        onLoad={() => setState("loaded")}
        onError={() => setState("failed")}
        className={cn(
          "relative size-full object-cover transition-opacity duration-500",
          state === "loaded" ? "opacity-100" : "opacity-0",
          className,
        )}
      />
    </>
  );
}
