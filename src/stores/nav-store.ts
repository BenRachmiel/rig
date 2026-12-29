import { create } from "zustand";
import type { SongID3 } from "@/types/api";

/** What lies over the page, the second over the first. */
export interface Layers {
  player: boolean;
  immersive: boolean;
}

interface NavStore {
  /** The phone's console is a pill, or gone with nothing on. */
  menuHidden: boolean;
  hideMenu: (menuHidden: boolean) => void;
  /** As the address has them: use `useFullPlayer`, which changes both. */
  layers: Layers;
  showLayers: (layers: Partial<Layers>) => void;
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  /** The songs a playlist is being chosen for. */
  adding: (() => Promise<SongID3[]>) | null;
  addToPlaylist: (songs: () => Promise<SongID3[]>) => void;
  doneAdding: () => void;
  /** Goes up when a playlist is made or added to, for the pages that show one. */
  playlistEdits: number;
  playlistEdited: () => void;
}

export const useNavStore = create<NavStore>((set) => ({
  menuHidden: false,
  hideMenu: (menuHidden) => set({ menuHidden }),
  layers: { player: false, immersive: false },
  showLayers: (layers) => set((s) => ({ layers: { ...s.layers, ...layers } })),
  settingsOpen: false,
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  adding: null,
  addToPlaylist: (adding) => set({ adding }),
  doneAdding: () => set({ adding: null }),
  playlistEdits: 0,
  playlistEdited: () => set((s) => ({ playlistEdits: s.playlistEdits + 1 })),
}));
