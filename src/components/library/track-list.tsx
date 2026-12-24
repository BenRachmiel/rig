"use client";

import { albumArtistOf } from "@/lib/album-order";
import Link from "next/link";
import { Play, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isValidEdit } from "@/lib/track-edits";
import { formatTime } from "@/lib/utils";
import type { TrackWithTags } from "@/app/library/[artist]/[album]/page";

interface TrackListProps {
  tracks: TrackWithTags[];
  artistName: string;
  albumName: string;
  editing?: boolean;
  saving?: Set<string>;
  onUpdateField?: (idx: number, field: string, value: string | number | null) => void;
  onSaveTrack?: (idx: number) => void;
}

function getVal(track: TrackWithTags, field: string) {
  if (field in track.edits) return track.edits[field];
  if (!track.tags) return "";
  return (track.tags as unknown as Record<string, unknown>)[field] ?? "";
}

export function TrackList({
  tracks,
  artistName,
  albumName,
  editing,
  saving,
  onUpdateField,
  onSaveTrack,
}: TrackListProps) {
  if (editing) {
    return (
      <div className="rounded-lg border divide-y">
        {tracks.map((track, idx) => {
          const yearVal = String(getVal(track, "year") ?? "");
          const yearInvalid = !isValidEdit(track.edits);
          const name = String(getVal(track, "title") || track.entry.name);
          return (
            <div
              key={track.entry.path}
              className={`flex flex-wrap md:flex-nowrap items-center gap-2 md:gap-3 px-4 py-2.5 ${track.dirty ? "bg-accent/30" : ""}`}
            >
              <span className="w-8 text-right text-sm text-muted-foreground font-mono shrink-0">
                {String(getVal(track, "track") ?? "")}
              </span>
              <Input
                value={String(getVal(track, "title") ?? "")}
                onChange={(e) => onUpdateField?.(idx, "title", e.target.value)}
                className="h-7 text-sm flex-1 min-w-0"
                placeholder="Title"
                aria-label={`Title of ${name}`}
              />
              {/* Breaks the row on a phone, so artist and genre get their own */}
              <div className="order-1 basis-full md:hidden" />
              <Input
                value={String(getVal(track, "artist") ?? "")}
                onChange={(e) => onUpdateField?.(idx, "artist", e.target.value)}
                className="h-7 text-sm order-1 flex-1 md:order-none md:flex-none md:w-[20%]"
                placeholder="Artist"
                aria-label={`Artist of ${name}`}
              />
              <Input
                value={String(getVal(track, "genre") ?? "")}
                onChange={(e) => onUpdateField?.(idx, "genre", e.target.value)}
                className="h-7 text-sm order-1 flex-1 md:order-none md:flex-none md:w-[15%]"
                placeholder="Genre"
                aria-label={`Genre of ${name}`}
              />
              <Input
                value={yearVal}
                onChange={(e) => onUpdateField?.(idx, "year", e.target.value)}
                aria-label={`Year of ${name}`}
                inputMode="numeric"
                pattern="[0-9]{4}"
                placeholder="Year"
                className={`h-7 text-sm w-16 shrink-0 ${yearInvalid ? "ring-1 ring-red-500" : ""}`}
              />
              <div className="w-7 shrink-0">
                {track.dirty && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => onSaveTrack?.(idx)}
                    aria-label={`Save ${name}`}
                    disabled={
                      saving?.has(track.entry.path) || yearInvalid
                    }
                  >
                    <Save className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="rounded-lg border divide-y">
      {tracks.map((track, idx) => {
        const trackArtist = String(getVal(track, "artist") ?? "");
        const showArtist = trackArtist && trackArtist !== artistName;
        return (
          <Link
            key={track.entry.path}
            href={`/reverb?artist=${encodeURIComponent(albumArtistOf(track.tags) ?? artistName)}&album=${encodeURIComponent(track.tags?.album ?? albumName)}&track=${idx + 1}`}
            className="group flex items-center gap-3 px-4 py-2.5 pointer-coarse:py-3.5 transition-colors hover:bg-accent"
            title="Play in Reverb"
          >
            <span className="w-8 text-right text-sm text-muted-foreground font-mono shrink-0">
              {String(getVal(track, "track") ?? "")}
            </span>
            <span className="flex-1 min-w-0 break-words text-sm">
              {String(getVal(track, "title") ?? track.entry.name)}
            </span>
            {showArtist && (
              <span className="text-xs text-muted-foreground truncate max-w-[20%] hidden md:block">
                {trackArtist}
              </span>
            )}
            {track.tags?.duration != null && (
              <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                {formatTime(track.tags.duration)}
              </span>
            )}
            <Play className="h-3.5 w-3.5 shrink-0 fill-current text-muted-foreground group-hover:text-foreground" />
          </Link>
        );
      })}
    </div>
  );
}
