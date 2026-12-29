"use client";

import { AnimatePresence, motion } from "motion/react";
import { Activity, AudioWaveform, Disc3, Layers } from "lucide-react";
import { Oscilloscope } from "./waveform";
import { Enlarge, ENLARGED_PX } from "@/components/ui/enlarge";
import { FadeImage } from "@/components/ui/fade-image";
import { reverbApi } from "@/lib/reverb-api";
import { REVERB_VIEWS, useSettingsStore, type ReverbView } from "@/stores/settings-store";
import type { Scope } from "@/lib/track-analyser";

const ART_SIZE = 768;
const VIEW_ICONS = { scope: AudioWaveform, wave: Activity, art: Disc3, both: Layers } as const;

interface StageProps {
  analyserNode: Scope | null;
  isPlaying: boolean;
  generation?: number;
  /** The listener asked for this generation. */
  quick?: boolean;
  coverArt?: string;
}

function Art({ coverArt }: { coverArt: string }) {
  return (
    // Around the pictures and not in each, so that it stays open when the song changes
    <Enlarge
      src={reverbApi.coverArtUrl(coverArt, ENLARGED_PX)}
      title="the cover"
      className="relative h-full max-w-full flex items-center justify-center rounded-lg"
    >
    <AnimatePresence mode="popLayout">
      <motion.div
        key={coverArt}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 1.02 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative aspect-square h-full max-w-full overflow-hidden rounded-lg border border-foreground/10"
        // Audio-reactive glow driven by the --rv-energy var from useAudioReactivity. Only the glow:
        // resizing the art with it moved the edges by a fraction of a pixel each frame, seen as jitter.
        style={{ boxShadow: "0 24px 80px -24px oklch(var(--rv-fg-oklch) / calc(0.04 + var(--rv-energy) * 0.25))" }}
      >
        <FadeImage src={reverbApi.coverArtUrl(coverArt, ART_SIZE)} draggable={false} />
      </motion.div>
    </AnimatePresence>
    </Enlarge>
  );
}

/** Reverb's visual: the oscilloscope, a single line, the cover art, or art and scope, per the persisted setting. */
export function ReverbStage({ analyserNode, isPlaying, generation, quick, coverArt }: StageProps) {
  const view = useSettingsStore((s) => s.reverbView);
  // Without art only the two traces have anything to show
  const effective: ReverbView = coverArt || view === "wave" ? view : "scope";
  const scope = (
    <Oscilloscope analyserNode={analyserNode} isPlaying={isPlaying} generation={generation} quick={quick} />
  );

  return (
    <div className="relative size-full flex flex-col items-center">
      {effective === "scope" && <motion.div key="scope" className="size-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{scope}</motion.div>}
      {effective === "wave" && (
        <motion.div key="wave" className="size-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Oscilloscope single analyserNode={analyserNode} isPlaying={isPlaying} generation={generation} quick={quick} />
        </motion.div>
      )}
      {effective === "art" && coverArt && (
        <motion.div key="art" className="size-full flex items-center justify-center py-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Art coverArt={coverArt} />
        </motion.div>
      )}
      {effective === "both" && coverArt && (
        <motion.div key="both" className="size-full flex flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="flex-[3] min-h-0 flex items-center justify-center pt-2">
            <Art coverArt={coverArt} />
          </div>
          <div className="flex-[2] min-h-0">{scope}</div>
        </motion.div>
      )}
    </div>
  );
}

/** Cycles scope → wave → art → both. */
export function useNextView() {
  const view = useSettingsStore((s) => s.reverbView);
  const set = useSettingsStore((s) => s.set);
  const next = REVERB_VIEWS[(REVERB_VIEWS.indexOf(view) + 1) % REVERB_VIEWS.length];
  return { view, next, showNext: () => set("reverbView", next) };
}

export function ViewToggle() {
  const { view, next, showNext } = useNextView();
  const Icon = VIEW_ICONS[view];

  return (
    <motion.button
      onClick={showNext}
      whileTap={{ scale: 0.88 }}
      className="absolute top-1 left-1 z-30 size-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
      aria-label={`Display: ${view}. Switch to ${next}`}
      title={`Display: ${view}`}
    >
      <Icon className="size-4" />
    </motion.button>
  );
}
