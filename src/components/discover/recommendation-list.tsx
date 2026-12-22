"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { becauseText } from "@/components/discover/helpers";
import type { Recommendation } from "@/lib/discover/recommend";

export function RecommendationList({
  items,
  onDismiss,
}: {
  items: Recommendation[];
  onDismiss: (item: Recommendation) => void;
}) {
  const top = items[0]?.score || 1;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li
          key={item.mbid}
          className="relative overflow-hidden rounded-lg border bg-card px-3 py-2 pointer-coarse:py-3 flex items-center gap-3"
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-primary/10"
            style={{ width: `${Math.max(4, (item.score / top) * 100)}%` }}
          />
          <div className="relative min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{item.name}</div>
            <div className="text-xs text-muted-foreground truncate">
              Because you have {becauseText(item.because)}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="relative shrink-0"
            aria-label={`Not interested in ${item.name}`}
            onClick={() => onDismiss(item)}
          >
            <X className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
