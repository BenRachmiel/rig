import { cn } from "@/lib/utils";
import type { TrackLyrics } from "@/lib/ingest/types";

const LYRICS: Record<TrackLyrics["state"], string> = {
  synced: "Synced lyrics", plain: "Lyrics without timing", instrumental: "Instrumental", missing: "No lyrics found",
  failed: "Lyrics lookup failed",
};

/** What was found for a track, with the words to read before approving them. */
export function TrackLyricsNote({ lyrics }: { lyrics: TrackLyrics | null }) {
  const label = lyrics ? LYRICS[lyrics.state] : "Lyrics not looked up yet";
  const gap = lyrics && lyrics.state !== "synced" && lyrics.state !== "instrumental";
  const tone = cn("text-xs", gap ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground");
  if (!lyrics?.text) return <p className={tone}>{label}{(lyrics?.state === "synced" || lyrics?.state === "plain") && " already in the file"}</p>;
  return (
    <details className={tone}>
      <summary className="cursor-pointer">{label}</summary>
      <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap text-muted-foreground">{lyrics.text}</p>
    </details>
  );
}
