import { useReverbSession } from "@/contexts/reverb-session-context";
import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import type { SongID3 } from "@/types/api";

/** A song's stars, 0 for none, and a setter that shows the change at once and takes it back if it fails. */
export function useRating(song: SongID3 | null | undefined): [number, (rating: number) => void] {
  const { state: { annotations }, dispatch } = useReverbSession();
  const rating = (song && annotations[song.id]?.rating) ?? song?.userRating ?? 0;
  const rate = (wanted: number) => {
    if (!song) return;
    const show = (rating: number) => dispatch({ type: "ANNOTATE", songId: song.id, change: { rating } });
    show(wanted);
    reverbApi.setRating(song.id, wanted).catch((e) => {
      show(rating);
      reportError("Could not save the rating")(e);
    });
  };
  return [rating, rate];
}
