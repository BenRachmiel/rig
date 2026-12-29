import { useReverbSession } from "@/contexts/reverb-session-context";
import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import type { SongID3 } from "@/types/api";

/**
 * Whether a song is a favorite, and a toggle that shows the change at once and takes it back if it
 * fails. The toggle tells whether it was saved.
 */
export function useFavorite(song: SongID3 | null | undefined): [boolean, () => Promise<boolean>] {
  const { state: { annotations }, dispatch } = useReverbSession();
  const starred = (song && annotations[song.id]?.starred) ?? !!song?.starred;
  const toggle = async () => {
    if (!song) return false;
    const show = (starred: boolean) => dispatch({ type: "ANNOTATE", songId: song.id, change: { starred } });
    show(!starred);
    try {
      await (starred ? reverbApi.unstar : reverbApi.star)(song.id);
      return true;
    } catch (e) {
      show(starred);
      reportError("Could not change the favorite")(e);
      return false;
    }
  };
  return [starred, toggle];
}
