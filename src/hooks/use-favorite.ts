import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import type { Annotation } from "@/app/reverb/reducer";
import type { SongID3 } from "@/types/api";

/** Whether a song is a favorite, and a toggle that shows the change at once and takes it back if it fails. */
export function useFavorite(
  song: SongID3 | null | undefined,
  annotations: Record<string, Annotation>,
  onAnnotate: (songId: string, change: Annotation) => void,
): [boolean, () => void] {
  const starred = (song && annotations[song.id]?.starred) ?? !!song?.starred;
  const toggle = () => {
    if (!song) return;
    onAnnotate(song.id, { starred: !starred });
    (starred ? reverbApi.unstar : reverbApi.star)(song.id).catch((e) => {
      onAnnotate(song.id, { starred });
      reportError("Could not change the favorite")(e);
    });
  };
  return [starred, toggle];
}
