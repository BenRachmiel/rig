"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSwipeable } from "react-swipeable";
import { AnimatePresence, motion } from "motion/react";
import { Captions, Heart, ListMusic, Maximize2, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useWaveform } from "@/hooks/use-waveform";
import { SeekBar } from "@/components/reverb/seek-bar";
import { SongContextMenu } from "@/components/library/song-menu";
import { SongList } from "@/components/playback/song-list";
import { RepeatButton, ShuffleButton } from "@/components/reverb/queue-modes";
import { SyncedLyrics } from "@/components/reverb/synced-lyrics";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { FadeImage } from "@/components/ui/fade-image";
import { songLinks } from "@/lib/album-path";
import { menuOpen } from "@/lib/menu-open";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import { MENU_SLIDE, useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";

const ART_PX = 128;
const POPOVER = "absolute bottom-full right-6 mb-2 z-40 w-96 h-96 flex flex-col rounded-lg border border-border bg-popover";
const NAME_LINK = "hover:text-foreground hover:underline";
type Panel = "lyrics" | "queue";
const PLAYER = "/reverb";
const BUTTON = "size-11 shrink-0 rounded-full flex items-center justify-center hover:bg-accent transition-colors";

/** The album that is on, docked under every page but Reverb, which is the full player. */
export function PlayerBar() {
  const pathname = usePathname();
  const { song } = usePlayback();
  const [panel, setPanel] = useState<Panel | null>(null);
  const isMobile = useMediaQuery(PHONE_QUERY);
  // On a phone the queue covers the page that a link in it leads to
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    if (isMobile) setPanel(null);
  }
  const menuHidden = useNavStore((s) => s.menuHidden);
  // At once, not after an animation: the full player is centred in what this leaves
  if (pathname.startsWith(PLAYER)) return null;
  return (
    // Into the place of the phone's bottom menu when that is away
    <div className={cn("relative shrink-0", MENU_SLIDE, menuHidden && "max-[861px]:translate-y-14")}>
    {/* Outside the bar, so that it is still drawn, with the last song, while it leaves */}
    <AnimatePresence>
      {song && <Bar key="player" song={song} isMobile={isMobile} panel={panel} setPanel={setPanel} />}
    </AnimatePresence>
    </div>
  );
}

interface BarProps {
  song: SongID3;
  isMobile: boolean;
  panel: Panel | null;
  setPanel: (panel: Panel | null) => void;
}

function Bar({ song, isMobile, panel, setPanel }: BarProps) {
  const engine = usePlayback();
  const { state, unqueue, move, end } = useReverbSession();
  // Not `isPlaying`: a track on its way can already be paused, with the old one still sounding
  const { wantsPlay } = engine;
  const seekLine = useWaveform(song, engine.buffered);
  const [starred, toggleStar] = useFavorite(song);

  const links = songLinks(song);
  const router = useRouter();
  const opened = () => useNavStore.getState().playerOpen(true);
  const swipeUp = useSwipeable({ onSwipedUp: () => { if (!menuOpen()) { opened(); router.push(PLAYER); } }, preventScrollOnSwipe: true });
  // Being here, the player is closed, however that was done
  useEffect(() => useNavStore.getState().playerOpen(false), []);
  // Escape closes what hangs over the page
  useEffect(() => {
    if (!panel || isMobile) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setPanel(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [panel, isMobile, setPanel]);
  const toggle = (which: Panel) => setPanel(panel === which ? null : which);

  const loading = engine.isBuffering || engine.isStalled;

  const cover = (
    <>
      <CoverPlaceholder />
      {song.coverArt && <FadeImage key={song.coverArt} src={reverbApi.coverArtUrl(song.coverArt, ART_PX)} alt="" />}
    </>
  );

  const art = (
    <SongContextMenu songs={async () => [song]} title={song.title} play={engine.resume}>
      {isMobile ? (
        // All of it opens the player: the album and the artist are a tap further there, or in the menu
        <Link href={PLAYER} onClick={opened} aria-label={`Open full player: ${song.title} by ${song.artist}`} className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted">{cover}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{song.title}</p>
            <p className="truncate text-xs text-muted-foreground">{song.artist}</p>
          </div>
        </Link>
      ) : (
        <div className="flex w-44 min-w-0 shrink-0 items-center gap-3 lg:w-64">
          <Link href={PLAYER} onClick={opened} aria-label="Open full player" title="Open full player" className="relative size-14 rounded-md shrink-0 overflow-hidden bg-muted">
            {cover}
          </Link>
          <div className="min-w-0">
            <p className="text-sm truncate"><Link href={links.album} className={NAME_LINK}>{song.title}</Link></p>
            <p className="text-xs text-muted-foreground truncate">
              <Link href={links.artist} className={NAME_LINK}>{song.artist}</Link>
              {" · "}
              <Link href={links.album} className={NAME_LINK}>{song.album}</Link>
            </p>
          </div>
        </div>
      )}
    </SongContextMenu>
  );

  const transport = (
    <div className="flex items-center gap-1 shrink-0">
      <button onClick={engine.previousTrack} className={BUTTON} aria-label="Previous track">
        <SkipBack className="size-4" />
      </button>
      <button
        onClick={wantsPlay ? engine.pause : engine.resume}
        className={cn(BUTTON, "focus-visible:outline-2 focus-visible:outline-ring", loading && "animate-pulse")}
        aria-label={wantsPlay ? "Pause" : "Play"}
      >
        {wantsPlay ? <Pause className="size-5 fill-current" /> : <Play className="size-5 ml-0.5 fill-current" />}
      </button>
      <button onClick={engine.nextTrack} className={BUTTON} aria-label="Next track">
        <SkipForward className="size-4" />
      </button>
    </div>
  );

  const seek = (
    <SeekBar
      inline
      className="flex-1 min-w-0"
      progress={engine.progress}
      duration={song.duration}
      buffered={seekLine.buffered}
      loading={loading}
      peaks={seekLine.peaks}
      onSeek={engine.seek}
    />
  );

  const close = (
    <button onClick={end} className={cn(BUTTON, "text-muted-foreground max-[861px]:size-9")} aria-label="Stop and close player">
      <X className="size-4" />
    </button>
  );

  const queueButton = (
    <button onClick={() => toggle("queue")} className={cn(BUTTON, "max-[861px]:size-9 pointer-coarse:size-11")} aria-label="Queue" aria-expanded={panel === "queue"}>
      <ListMusic className={cn("size-4", panel !== "queue" && "text-muted-foreground")} />
    </button>
  );

  const queueList = (
    <SongList
      queue
      shuffled={state.unshuffled !== null}
      name="the queue"
      items={state.queue}
      current={state.albumTrackIndex}
      onSelect={engine.playAlbumTrack}
      onRemove={unqueue}
      onMove={move}
    />
  );
  const modes = <><ShuffleButton /><RepeatButton /></>;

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
          {isMobile ? (
            <div {...swipeUp} className="touch-pan-x px-3 pt-2 pb-1">
              <div className="flex items-center gap-1">
                {art}
                {transport}
                {close}
              </div>
              <div className="flex items-center">{seek}{queueButton}</div>
              <Sheet open={panel === "queue"} onOpenChange={(open) => !open && setPanel(null)}>
                <SheetContent side="bottom" showCloseButton={false} className="h-[75dvh]! gap-0 rounded-t-xl p-2">
                  <div className="flex items-center pl-3">
                    <SheetTitle className="flex-1">Queue</SheetTitle>
                    {modes}
                  </div>
                  {queueList}
                </SheetContent>
              </Sheet>
            </div>
          ) : (
            <div className="flex items-center gap-4 h-22 px-6">
              {art}
              <button onClick={toggleStar} className={BUTTON} aria-label="Favorite" aria-pressed={starred}>
                <Heart className={cn("size-4", starred && "fill-foreground")} />
              </button>
              {transport}
              {seek}
              <div className="flex items-center shrink-0">
                <button onClick={() => toggle("lyrics")} className={BUTTON} aria-label="Lyrics" aria-expanded={panel === "lyrics"}>
                  <Captions className={cn("size-4", panel !== "lyrics" && "text-muted-foreground")} />
                </button>
                {queueButton}
                <Link href={PLAYER} onClick={opened} className={BUTTON} aria-label="Open full player" title="Open full player">
                  <Maximize2 className="size-4 text-muted-foreground" />
                </Link>
                {close}
              </div>
              {panel === "queue" && (
                <div className={POPOVER}>
                  <div className="flex items-center border-b pl-4">
                    <h2 className="flex-1 text-sm font-medium">Queue</h2>
                    {modes}
                  </div>
                  {queueList}
                </div>
              )}
              {panel === "lyrics" && (
                <div className={POPOVER}>
                  <SyncedLyrics key={song.id} songId={song.id} position={engine.position} onSeek={engine.seek} view="scroll" />
                </div>
              )}
            </div>
          )}
        </motion.div>
  );
}
