import { useEffect } from "react";
import { restorePeaks, useDownload, useWaveforms } from "@/lib/waveform";
import type { SongID3 } from "@/types/api";

/**
 * What the seek line of the song that is on shows: its outline once known, and how far it has
 * arrived, by the player's own buffer or the download ahead of it (the browser stops short).
 */
export function useWaveform(song: SongID3 | null | undefined, buffered: number) {
  const id = song?.id;
  useEffect(() => {
    if (id) restorePeaks(id);
  }, [id]);
  const peaks = useWaveforms((s) => (id ? s[id] : undefined));
  const downloaded = useDownload((s) => (s.id === id ? s.fraction : 0));
  return { peaks, buffered: Math.max(buffered, downloaded) };
}
