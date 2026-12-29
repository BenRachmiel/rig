import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import type { Annotation } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";

/** A song's stars, 0 for none, and a setter that shows the change at once and takes it back if it fails. */
export function useRating(
  song: SongID3 | null | undefined,
  annotations: Record<string, Annotation>,
  onAnnotate: (songId: string, change: Annotation) => void,
): [number, (rating: number) => void] {
  const rating = (song && annotations[song.id]?.rating) ?? song?.userRating ?? 0;
  const rate = (wanted: number) => {
    if (!song) return;
    onAnnotate(song.id, { rating: wanted });
    reverbApi.setRating(song.id, wanted).catch((e) => {
      onAnnotate(song.id, { rating });
      reportError("Could not save the rating")(e);
    });
  };
  return [rating, rate];
}
