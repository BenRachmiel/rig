import { create } from "zustand";

interface NavStore {
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

export const useNavStore = create<NavStore>((set) => ({
  settingsOpen: false,
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
}));
