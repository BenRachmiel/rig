import { create } from "zustand";
export interface PlaybackTrack {
  title: string;
  artist: string;
  coverArt: string;
}

interface PlaybackStore {
  track: PlaybackTrack | null;
  isPlaying: boolean;
  progress: number;
  isBuffering: boolean;

  // Control callbacks — set by PlaybackProvider, called by mini-player
  controls: {
    pause: () => void;
    resume: () => Promise<void>;
    next: () => Promise<void>;
  };

  setTrack: (track: PlaybackTrack | null) => void;
  setIsPlaying: (playing: boolean) => void;
  setProgress: (progress: number) => void;
  setIsBuffering: (buffering: boolean) => void;
  setControls: (controls: PlaybackStore["controls"]) => void;
}

const noopControls = {
  pause: () => {},
  resume: async () => {},
  next: async () => {},
};

export const usePlaybackStore = create<PlaybackStore>((set, get) => ({
  track: null,
  isPlaying: false,
  progress: 0,
  isBuffering: false,
  controls: noopControls,

  setTrack: (track) => set({ track }),
  setIsPlaying: (playing) => {
    if (get().isPlaying === playing) return;
    set({ isPlaying: playing });
  },
  setProgress: (progress) => {
    if (get().progress === progress) return;
    set({ progress });
  },
  setIsBuffering: (buffering) => {
    if (get().isBuffering === buffering) return;
    set({ isBuffering: buffering });
  },
  setControls: (controls) => set({ controls }),
}));
