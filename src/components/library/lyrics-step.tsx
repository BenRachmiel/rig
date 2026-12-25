"use client";

import { useEffect, useEffectEvent, type Dispatch, type SetStateAction } from "react";
import { Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { TrackLyricsNote } from "@/components/library/track-lyrics-note";
import { albumFiles } from "@/lib/album-files";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import type { TrackLyrics } from "@/lib/ingest/types";

const AT_ONCE = 4;

export interface LyricsRow {
  file: string;
  title: string;
  /** Null until it has been looked up. */
  lyrics: TrackLyrics | null;
  approved: boolean;
}

export const lyricsToWrite = (rows: LyricsRow[]) => rows.filter((r) => r.approved && r.lyrics?.text);

/** Looks up every track of an album, reporting each as it comes in. */
export async function lookUpAlbum(files: string[], onFound: (row: LyricsRow) => void, stopped: () => boolean) {
  const waiting = [...files];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let file = waiting.shift(); file && !stopped(); file = waiting.shift()) {
        try {
          const { title, lyrics } = await libraryApi.findLyrics(file);
          onFound({ file, title, lyrics, approved: !!lyrics.text });
        } catch (e) {
          console.error(`lyrics for ${file}:`, e);
          onFound({ ...pendingRow(file), lyrics: { state: "failed", text: "" } });
        }
      }
    }),
  );
}

const pendingRow = (file: string): LyricsRow => ({ file, title: file.split("/").pop()!, lyrics: null, approved: false });

interface Props {
  artist: string;
  album: string;
  rows: LyricsRow[];
  disabled: boolean;
  onRows: Dispatch<SetStateAction<LyricsRow[]>>;
}

/** Finds lyrics for one album and lets each be read and left out. Mount it anew for each album. */
export function LyricsStep({ artist, album, rows, disabled, onRows }: Props) {
  const start = useEffectEvent(async (stopped: () => boolean) => {
    // Only MP3 tags can be written
    const files = (await albumFiles(artist, album)).filter((f) => f.toLowerCase().endsWith(".mp3"));
    if (stopped()) return;
    onRows(files.map(pendingRow));
    await lookUpAlbum(
      files,
      (found) => { if (!stopped()) onRows((all) => all.map((r) => (r.file === found.file ? found : r))); },
      stopped,
    );
  });
  useEffect(() => {
    let current = true;
    start(() => !current).catch((e) => { if (current) reportError("Could not look up lyrics")(e); });
    return () => { current = false; };
  }, []);

  return (
    <ul className="flex flex-col divide-y">
      {rows.map((row) => (
        <li key={row.file} className="flex items-start gap-3 py-2">
          <Checkbox
            className="mt-0.5"
            aria-label={`Save lyrics for ${row.title}`}
            checked={row.approved}
            disabled={disabled || !row.lyrics?.text}
            onCheckedChange={(approved) => onRows((all) => all.map((r) => (r.file === row.file ? { ...r, approved } : r)))}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{row.title}</p>
            {row.lyrics ? (
              <TrackLyricsNote lyrics={row.lyrics} />
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                Looking on LRCLIB
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
