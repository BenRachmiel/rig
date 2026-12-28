"use client";

import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { becauseText } from "@/components/discover/helpers";
import { discoverApi } from "@/lib/discover-api";
import type { Recommendation } from "@/lib/discover/recommend";
import type { TopAlbum } from "@/lib/discover/listenbrainz";
import { bandcampSearchUrl, musicBrainzReleaseGroupUrl, rymSearchUrl } from "@/lib/links";
import { cn } from "@/lib/utils";

const linkClass = "text-primary hover:underline";

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
    </a>
  );
}

function Row({ item, top, onDismiss }: { item: Recommendation; top: number; onDismiss?: (item: Recommendation) => void }) {
  const [open, setOpen] = useState(false);
  const [albums, setAlbums] = useState<TopAlbum[] | null>(null);

  const toggle = async () => {
    setOpen(!open);
    if (open || albums) return;
    try {
      setAlbums(await discoverApi.albums(item.mbid));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load albums");
      setOpen(false);
    }
  };

  return (
    <li className="relative overflow-hidden rounded-lg border bg-card">
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 bg-primary/10"
        style={{ width: `${Math.max(4, (item.score / top) * 100)}%` }}
      />
      <div className="relative px-3 py-2 pointer-coarse:py-3 flex items-center gap-3">
        <button className="min-w-0 flex-1 text-left" onClick={toggle} aria-expanded={open}>
          <div className="text-sm font-medium truncate">{item.name}</div>
          <div className="text-xs text-muted-foreground truncate">Because you have {becauseText(item.because)}</div>
        </button>
        <Button variant="ghost" size="icon" aria-label={`Albums by ${item.name}`} onClick={toggle}>
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </Button>
        {onDismiss && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Not interested in ${item.name}`}
            onClick={() => onDismiss(item)}
          >
            <X className="size-4" />
          </Button>
        )}
      </div>

      {open && (
        <div className="relative border-t px-3 py-2 flex flex-col gap-1.5 text-xs">
          <div className="text-muted-foreground">
            {item.name}: <Link href={bandcampSearchUrl(item.name)}>Bandcamp</Link> ·{" "}
            <Link href={rymSearchUrl(item.name)}>RYM</Link>
          </div>
          {!albums ? (
            <div className="text-muted-foreground">Loading albums…</div>
          ) : albums.length === 0 ? (
            <div className="text-muted-foreground">No albums on record.</div>
          ) : (
            albums.map((a) => (
              <div key={a.mbid} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-sm">{a.name}</span>
                {a.year && <span className="text-muted-foreground">{a.year}</span>}
                <span className="text-muted-foreground">·</span>
                <Link href={bandcampSearchUrl(item.name, a.name)}>Bandcamp</Link>
                <Link href={rymSearchUrl(item.name, a.name)}>RYM</Link>
                <Link href={musicBrainzReleaseGroupUrl(a.mbid)}>MusicBrainz</Link>
              </div>
            ))
          )}
        </div>
      )}
    </li>
  );
}

export function RecommendationList({
  items,
  onDismiss,
}: {
  items: Recommendation[];
  /** Absent for those who may not dismiss. */
  onDismiss?: (item: Recommendation) => void;
}) {
  const top = items[0]?.score || 1;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <Row key={item.mbid} item={item} top={top} onDismiss={onDismiss} />
      ))}
    </ul>
  );
}
