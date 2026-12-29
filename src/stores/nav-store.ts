import { create } from "zustand";
import type { SongID3 } from "@/types/api";

interface NavStore {
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  /** The songs a playlist is being chosen for. */
  adding: (() => Promise<SongID3[]>) | null;
  addToPlaylist: (songs: () => Promise<SongID3[]>) => void;
  doneAdding: () => void;
}

export const useNavStore = create<NavStore>((set) => ({
  settingsOpen: false,
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  adding: null,
  addToPlaylist: (adding) => set({ adding }),
  doneAdding: () => set({ adding: null }),
}));
