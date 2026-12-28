import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ReverbView = "scope" | "wave" | "art" | "both";

export type LyricsView = "lines" | "scroll" | "focus" | "side" | "off";

export const LYRICS_VIEWS: LyricsView[] = ["lines", "scroll", "focus", "side", "off"];

export const REVERB_VIEWS: ReverbView[] = ["scope", "wave", "art", "both"];

export const DEFAULT_CHAT_SHARE = 35;

export interface Settings {
  theme: "dark" | "light" | "system";
  normalizationEnabled: boolean;
  /** Whether the ridgeline on the home page moves. */
  homeMotion: boolean;
  /** The desktop sidebar as a rail of icons. */
  sidebarCollapsed: boolean;
  reverbView: ReverbView;
  lyricsView: LyricsView;
  /** Width of the chat on the import page, in percent. */
  importChatShare: number;
}

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      theme: "dark",
      normalizationEnabled: true,
      homeMotion: false,
      sidebarCollapsed: false,
      reverbView: "scope",
      lyricsView: "lines",
      importChatShare: DEFAULT_CHAT_SHARE,
      set: (key, value) => set({ [key]: value }),
    }),
    {
      name: "rig:settings",
      onRehydrateStorage: () => () => {
        if (typeof window === "undefined") return;
        const old = localStorage.getItem("rig:normalize");
        if (old !== null) {
          useSettingsStore.setState({ normalizationEnabled: old !== "false" });
          localStorage.removeItem("rig:normalize");
        }
      },
    },
  ),
);
