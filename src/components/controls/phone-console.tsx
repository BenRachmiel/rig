"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSwipeable } from "react-swipeable";
import { AnimatePresence, motion } from "motion/react";
import { Ellipsis, Settings } from "lucide-react";
import { SongContextMenu } from "@/components/library/song-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { usePlayback } from "@/contexts/playback-context";
import { useFullPlayer } from "@/hooks/use-full-player";
import { menuOpen } from "@/lib/menu-open";
import { cn } from "@/lib/utils";
import { MENU_SLIDE, useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";
import { EndButton, PlayButton, QueueButton, QueueList, QueueModes, SkipButton, SongCover, SongSeek } from "./parts";
import { usePlaces } from "./places";

const PHONE_ITEM = "flex flex-col items-center justify-center gap-0.5 min-w-14 h-12 rounded-md text-xs transition-colors";
const tone = (on: boolean) => (on ? "text-foreground" : "text-muted-foreground");

/** Everything at the bottom of a phone: what is on, and the menu. */
export function PhoneConsole() {
  return <><PhonePlayer /><PhoneMenu /></>;
}

function PhoneMenu() {
  const { main, rest } = usePlaces();
  const openSettings = useNavStore((s) => s.openSettings);
  const menuHidden = useNavStore((s) => s.menuHidden);
  const hideMenu = useNavStore((s) => s.hideMenu);
  return (
    <nav
      onFocus={() => hideMenu(false)}
      className={cn("fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-border bg-background flex items-center justify-around px-2", MENU_SLIDE, menuHidden && "translate-y-full")}
    >
      {main.map(({ href, label, icon: Icon, here }) => (
        <Link key={href} href={href} className={cn(PHONE_ITEM, tone(here))}>
          <Icon className="size-5" />
          {label}
        </Link>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger className={cn(PHONE_ITEM, tone(rest.some((p) => p.here)))}>
          <Ellipsis className="size-5" />
          More
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-44">
          {rest.map(({ href, label, icon: Icon }) => (
            <DropdownMenuItem key={href} className="min-h-11 px-3" render={<Link href={href} />}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem className="min-h-11 px-3" onClick={openSettings}>
            <Settings />
            Settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );
}

function PhonePlayer() {
  const { song } = usePlayback();
  const player = useFullPlayer();
  const menuHidden = useNavStore((s) => s.menuHidden);
  // At once, not after an animation: the full player is centred in what this leaves
  if (player.isOpen) return null;
  return (
    // Into the place of the menu when that is away
    <div className={cn("relative shrink-0", MENU_SLIDE, menuHidden && "translate-y-14")}>
      {/* Outside the bar, so that it is still drawn, with the last song, while it leaves */}
      <AnimatePresence>{song && <Bar key="player" song={song} />}</AnimatePresence>
    </div>
  );
}

function Bar({ song }: { song: SongID3 }) {
  const engine = usePlayback();
  const { open } = useFullPlayer();
  const pathname = usePathname();
  // It covers the page that a link in it leads to
  const [queueOn, setQueueOn] = useState<string | null>(null);
  const queueOpen = queueOn === pathname;
  const swipeUp = useSwipeable({ onSwipedUp: () => { if (!menuOpen()) open(); }, preventScrollOnSwipe: true });
  // Being here, the player is closed, however that was done
  useEffect(() => useNavStore.getState().playerOpen(false), []);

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
      <div {...swipeUp} className="touch-pan-x px-3 pt-2 pb-1">
        <div className="flex items-center gap-1">
          <SongContextMenu songs={async () => [song]} title={song.title} play={engine.resume}>
            {/* All of it opens the player: the album and the artist are a tap further there, or in the menu */}
            <button onClick={open} aria-label={`Open full player: ${song.title} by ${song.artist}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-muted"><SongCover song={song} /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{song.title}</p>
                <p className="truncate text-xs text-muted-foreground">{song.artist}</p>
              </div>
            </button>
          </SongContextMenu>
          <div className="flex shrink-0 items-center gap-1"><SkipButton back /><PlayButton /><SkipButton /></div>
          <EndButton />
        </div>
        <div className="flex items-center"><SongSeek song={song} /><QueueButton open={queueOpen} onClick={() => setQueueOn(queueOpen ? null : pathname)} /></div>
        <Sheet open={queueOpen} onOpenChange={(to) => !to && setQueueOn(null)}>
          <SheetContent side="bottom" showCloseButton={false} className="h-[75dvh]! gap-0 rounded-t-xl p-2">
            <div className="flex items-center pl-3">
              <SheetTitle className="flex-1">Queue</SheetTitle>
              <QueueModes />
            </div>
            <QueueList />
          </SheetContent>
        </Sheet>
      </div>
    </motion.div>
  );
}
