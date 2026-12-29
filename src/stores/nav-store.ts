import { create } from "zustand";
import type { SongID3 } from "@/types/api";

/** How the phone's bottom menu and the player above it move, together. */
export const MENU_SLIDE = "transition-transform duration-300 ease-out motion-reduce:transition-none";

interface NavStore {
  /** The phone's bottom menu is out of the way. */
  menuHidden: boolean;
  hideMenu: (menuHidden: boolean) => void;
  /** The full player was opened from a page of ours, which is there to go back to. */
  playerOpened: boolean;
  playerOpen: (playerOpened: boolean) => void;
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
  playerOpened: false,
  playerOpen: (playerOpened) => set({ playerOpened }),
  settingsOpen: false,
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  adding: null,
  addToPlaylist: (adding) => set({ adding }),
  doneAdding: () => set({ adding: null }),
  playlistEdits: 0,
  playlistEdited: () => set((s) => ({ playlistEdits: s.playlistEdits + 1 })),
}));
