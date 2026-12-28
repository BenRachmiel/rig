import { useEffect } from "react";
import { fetchPeaks, MAX_WAVEFORM_S, providePeaks, restorePeaks, useWaveforms } from "@/lib/waveform";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";

/** Buffered this far, the element has the whole track: MP3 ends are not exact. */
const WHOLE = 0.99;
/**
 * With this much buffered ahead, fetching the rest will not starve playback. Waiting for all of it
 * would not do: browsers stop reading a long track a minute or so ahead.
 */
const RUNWAY_S = 30;

/** The outline of the song that is on: stored from before, else made once playback is well ahead. */
export function useWaveform(song: SongID3 | null | undefined, buffered: number, position: number) {
  const id = song?.id;
  const ready =
    !!song && song.duration <= MAX_WAVEFORM_S &&
    (buffered >= WHOLE || buffered * song.duration - position >= RUNWAY_S);
  useEffect(() => {
    if (id) restorePeaks(id);
  }, [id]);
  useEffect(() => {
    // The listener asked to spare their data
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (id && ready && !saving) providePeaks(id, () => fetchPeaks(reverbApi.streamUrl(id)));
  }, [id, ready]);
  return useWaveforms((s) => (id ? s[id] : undefined));
}
