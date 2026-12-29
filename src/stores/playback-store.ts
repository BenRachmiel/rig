import { create } from "zustand";
import type { SongID3 } from "@/types/api";

/** What is on, for lists that mark it without following the playback position. */
export const usePlaybackStore = create<{ song: SongID3 | null; isPlaying: boolean; wantsPlay: boolean }>(() => ({
  song: null,
  isPlaying: false,
  wantsPlay: false,
}));
