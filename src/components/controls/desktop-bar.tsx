"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Captions, Heart, Maximize2 } from "lucide-react";
import { SongContextMenu } from "@/components/library/song-menu";
import { SyncedLyrics } from "@/components/reverb/synced-lyrics";
import { usePlayback } from "@/contexts/playback-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useFullPlayer } from "@/hooks/use-full-player";
import { songLinks } from "@/lib/album-path";
import { cn } from "@/lib/utils";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";
import { BUTTON, EndButton, PlayButton, QueueButton, QueueList, QueueModes, SkipButton, SongCover, SongSeek } from "./parts";

const POPOVER = "absolute bottom-full right-6 mb-2 z-40 w-96 h-96 flex flex-col rounded-lg border border-border bg-popover";
const NAME_LINK = "hover:text-foreground hover:underline";
type Panel = "lyrics" | "queue";

/** What is on, along the bottom of a desktop. */
export function DesktopBar() {
  const { song } = usePlayback();
  const player = useFullPlayer();
  // Kept here, so that it is open again when the full player is closed
  const [panel, setPanel] = useState<Panel | null>(null);
  // At once, not after an animation: the full player is centred in what this leaves
  if (player.isOpen) return null;
  return (
    // Outside the bar, so that it is still drawn, with the last song, while it leaves
    <AnimatePresence>{song && <Bar key="player" song={song} panel={panel} setPanel={setPanel} />}</AnimatePresence>
  );
}

function Bar({ song, panel, setPanel }: { song: SongID3; panel: Panel | null; setPanel: (panel: Panel | null) => void }) {
  const engine = usePlayback();
  const { open } = useFullPlayer();
  const [starred, toggleStar] = useFavorite(song);
  const links = songLinks(song);
  // Being here, the player is closed, however that was done
  useEffect(() => useNavStore.getState().playerOpen(false), []);
  // Escape closes what hangs over the page
  useEffect(() => {
    if (!panel) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setPanel(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [panel, setPanel]);
  const toggle = (which: Panel) => setPanel(panel === which ? null : which);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className="relative shrink-0 border-t border-border bg-background"
      role="region"
      aria-label="Player"
    >
      <div className="flex items-center gap-4 h-22 px-6">
        <SongContextMenu songs={async () => [song]} title={song.title} play={engine.resume}>
          <div className="flex w-44 min-w-0 shrink-0 items-center gap-3 lg:w-64">
            <button onClick={open} aria-label="Open full player" title="Open full player" className="relative size-14 rounded-md shrink-0 overflow-hidden bg-muted">
              <SongCover song={song} />
            </button>
            <div className="min-w-0">
              <p className="text-sm truncate"><Link href={links.album} className={NAME_LINK}>{song.title}</Link></p>
              <p className="text-xs text-muted-foreground truncate">
                <Link href={links.artist} className={NAME_LINK}>{song.artist}</Link>
                {" · "}
                <Link href={links.album} className={NAME_LINK}>{song.album}</Link>
              </p>
            </div>
          </div>
        </SongContextMenu>
        <button onClick={toggleStar} className={BUTTON} aria-label="Favorite" aria-pressed={starred}>
          <Heart className={cn("size-4", starred && "fill-foreground")} />
        </button>
        <div className="flex shrink-0 items-center gap-1"><SkipButton back /><PlayButton /><SkipButton /></div>
        <SongSeek song={song} />
        <div className="flex items-center shrink-0">
          <button onClick={() => toggle("lyrics")} className={BUTTON} aria-label="Lyrics" aria-expanded={panel === "lyrics"}>
            <Captions className={cn("size-4", panel !== "lyrics" && "text-muted-foreground")} />
          </button>
          <QueueButton open={panel === "queue"} onClick={() => toggle("queue")} />
          <button onClick={open} className={BUTTON} aria-label="Open full player" title="Open full player">
            <Maximize2 className="size-4 text-muted-foreground" />
          </button>
          <EndButton />
        </div>
        {panel === "queue" && (
          <div className={POPOVER}>
            <div className="flex items-center border-b pl-4">
              <h2 className="flex-1 text-sm font-medium">Queue</h2>
              <QueueModes />
            </div>
            <QueueList />
          </div>
        )}
        {panel === "lyrics" && (
          <div className={POPOVER}>
            <SyncedLyrics key={song.id} songId={song.id} position={engine.position} onSeek={engine.seek} view="scroll" />
          </div>
        )}
      </div>
    </motion.div>
  );
}
