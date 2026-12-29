"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Captions, Ellipsis, Heart, ListMusic, Maximize2, Search, Settings, type LucideIcon } from "lucide-react";
import { Mark } from "@/components/layout/mark";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { SyncedLyrics } from "@/components/reverb/synced-lyrics";
import { Kbd } from "@/components/ui/kbd";
import { usePlayback } from "@/contexts/playback-context";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useFullPlayer } from "@/hooks/use-full-player";
import { useMac } from "@/hooks/use-mac";
import { useMediaQuery } from "@/hooks/use-media-query";
import { songLinks } from "@/lib/album-path";
import { isPageShortcut, isSearchKey, isTaken } from "@/lib/shortcut";
import { cn, formatTime } from "@/lib/utils";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";
import { PlayButton, QueueList, QueueModes, RowWord, SkipButton, SongCover, SongSeek, useSongOn } from "./parts";
import { PlaceButton } from "./place-button";
import { usePlaces } from "./places";
import { Rise, RiseAction } from "./rise";
import { SearchPanel } from "./search-panel";

/** Tailwind's `xl`: from here on the line has room for every place and tool. */
const WIDE_QUERY = "(min-width: 1280px)";
const TOOL = "flex size-9 shrink-0 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground pointer-coarse:size-11";
const NAME_LINK = "hover:text-foreground hover:underline";
const SEPARATOR = "h-4 w-px shrink-0 bg-input";
const FADE = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.3 } };

type Panel = "search" | "lyrics" | "queue";

/** The line along the bottom of a desktop: the waveform of what is on, and under it the places, the transport and the song. */
export function DesktopBar() {
  const engine = usePlayback();
  const pathname = usePathname();
  const wide = useMediaQuery(WIDE_QUERY);
  const openSettings = useNavStore((s) => s.openSettings);
  const { song } = engine;
  /** With the page it was opened on, which the search panel goes away with. */
  const [opened, setOpened] = useState<{ panel: Panel; on: string } | null>(null);
  const panel = opened?.panel === "search" && opened.on !== pathname ? null : opened?.panel;

  const bar = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpened(null), []);
  const show = useCallback((panel: Panel) => setOpened({ panel, on: pathname }), [pathname]);
  const showLyrics = useCallback(() => show("lyrics"), [show]);
  const toggle = (which: Panel) => (panel === which ? close() : show(which));

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // Under a layer that covers it, as the full player does, the keys are that layer's
    if (e.defaultPrevented || bar.current?.closest("[inert]")) return;
    if (isSearchKey(e) && (panel === "search" || !isTaken(e))) {
      e.preventDefault();
      toggle("search");
    } else if (e.key === "Escape" && panel) {
      close();
    } else if (e.key === " " && song && isPageShortcut(e)) {
      e.preventDefault();
      if (engine.wantsPlay) engine.pause();
      else engine.resume();
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  return (
    <>
      {panel === "search" && <div onClick={close} className="fixed inset-0 z-30 bg-background/60 animate-in fade-in duration-300" />}
      {/* Hidden by width too: the server does not know the window's */}
      <div ref={bar} className="relative z-30 shrink-0 bg-background max-[861px]:hidden" role="region" aria-label="Controls">
        <div className="pointer-events-none absolute inset-x-0 bottom-full h-8 bg-linear-to-t from-background to-transparent" />
        <div className="relative h-8 px-6">
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-foreground/15" />
          <AnimatePresence>
            {song && <motion.div key="seek" {...FADE} className="relative"><SongSeek song={song} edge /></motion.div>}
          </AnimatePresence>
        </div>
        {/* What is in it sits a little high, for the marks on the edge under it */}
        <div className="grid h-[54px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-7 px-6 pb-[5px] max-xl:gap-x-5 max-[1100px]:grid-cols-[auto_auto_minmax(0,1fr)]">
          <Places searching={panel === "search"} onSearch={() => toggle("search")} />
          <div className="flex min-w-[132px] justify-center">
            <AnimatePresence>
              {song && (
                <motion.div key="transport" {...FADE} className="flex items-center [&_svg]:size-[18px] [&_svg]:stroke-[1.75]">
                  <SkipButton back /><PlayButton /><SkipButton />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="flex min-w-0 items-center justify-end">
            <AnimatePresence>
              {song && (
                <motion.div key="song" {...FADE} className="flex min-w-0 flex-1 items-center gap-1">
                  <Song song={song} panel={panel} onToggle={toggle} />
                </motion.div>
              )}
            </AnimatePresence>
            <Tool label="Settings" icon={Settings} onClick={openSettings} className="max-xl:hidden" />
          </div>
        </div>
        {song && panel === "queue" && <Queue />}
        {song && panel === "lyrics" && (
          <Rise
            label="Lyrics"
            detail={song.title}
            actions={<RiseAction onClick={close} aria-label="Close">Esc</RiseAction>}
            className="right-6 h-[min(26rem,calc(100dvh-9rem))] w-[400px] has-data-no-lyrics:h-auto"
          >
            <SyncedLyrics key={song.id} songId={song.id} position={engine.position} onSeek={engine.seek} view="scroll" />
          </Rise>
        )}
        {panel === "search" && <SearchPanel onClose={close} onLyrics={song && !wide ? showLyrics : undefined} />}
      </div>
    </>
  );
}

/** The mark and the places. In a narrow window the rarer ones are in the search panel. */
function Places({ searching, onSearch }: { searching: boolean; onSearch: () => void }) {
  const { main, rest } = usePlaces();
  const mac = useMac();
  const keys = mac ? "⌘ K" : "Ctrl K";
  const search = { onClick: onSearch, "aria-expanded": searching, "aria-keyshortcuts": mac ? "Meta+K" : "Control+K" };
  const place = ({ href, label, here }: (typeof main)[number], className?: string) => (
    <PlaceButton key={href} href={href} aria-current={here ? "page" : undefined} className={cn("group relative -mb-[5px] h-[54px] shrink-0 cursor-pointer px-[11px] outline-none before:absolute before:inset-x-0.5 before:inset-y-[11px] before:rounded-md focus-visible:before:outline-2 focus-visible:before:outline-ring", className)}>
      <RowWord on={here} className="pb-[5px]">{label}</RowWord>
    </PlaceButton>
  );
  return (
    <nav aria-label="Main" className="flex min-w-0 items-center">
      <PlaceButton href="/" aria-label="rig" className="mr-2.5 flex shrink-0 cursor-pointer items-center gap-2 text-[17px] font-bold tracking-tight pointer-coarse:h-11">
        <Mark className="size-6" />
        <span className="max-[1360px]:hidden">rig</span>
      </PlaceButton>
      {main.map((p) => place(p))}
      {rest.map((p) => place(p, "max-xl:hidden"))}
      <Tool label={`More places and search (${keys})`} icon={Ellipsis} {...search} className={cn("xl:hidden", rest.some((p) => p.here) && "text-foreground")} />
      <span className={cn(SEPARATOR, "mx-2.5 max-xl:hidden")} />
      <button
        {...search}
        aria-label="Search or go to"
        title={`Search or go to (${keys})`}
        className="flex h-7 shrink-0 items-center gap-2 rounded-[7px] pr-1.5 pl-2 text-muted-foreground transition-colors hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground pointer-coarse:h-11 max-xl:hidden"
      >
        <Search className="size-[15px] stroke-[1.75]" />
        <Kbd>{keys}</Kbd>
      </button>
    </nav>
  );
}

function Song({ song, panel, onToggle }: { song: SongID3; panel?: Panel | null; onToggle: (panel: Panel) => void }) {
  const engine = usePlayback();
  const { open } = useFullPlayer();
  const [starred, toggleStar] = useFavorite(song);
  const links = songLinks(song);
  const menu = useSongOn(song);
  const loading = engine.isBuffering || engine.isStalled;
  return (
    <>
      <SongContextMenu {...menu}>
        <div className="mr-auto -ml-1 flex h-11 max-w-[340px] min-w-0 items-center gap-2.5 rounded-lg pr-0.5 pl-1 transition-colors has-data-popup-open:bg-accent data-popup-open:bg-accent">
          {/* The button at the end does the same for the keyboard */}
          <button onClick={open} tabIndex={-1} aria-label="Open full player" title="Open full player" className="relative size-9 shrink-0 overflow-hidden rounded-[5px] border bg-muted">
            <SongCover song={song} />
          </button>
          <div className="min-w-0 flex-1">
            <button onClick={open} tabIndex={-1} title={song.title} className="block max-w-full truncate text-[14.5px] leading-[18px] font-medium hover:underline">{song.title}</button>
            <p className="truncate text-[12.5px] leading-4 text-muted-foreground">
              <Link href={links.artist} className={NAME_LINK}>{song.artist}</Link>
              <span className="max-xl:hidden">{" · "}<Link href={links.album} className={NAME_LINK}>{song.album}</Link></span>
            </p>
          </div>
          <SongMenu {...menu} />
        </div>
      </SongContextMenu>
      <p className="mx-3 shrink-0 max-xl:mx-1 font-mono text-xs text-muted-foreground tabular-nums">
        <span className="text-foreground">{loading ? "–:––" : formatTime(engine.position)}</span>
        <span className="max-xl:hidden"> / {formatTime(song.duration)}</span>
      </p>
      <Tool label="Favorite" icon={Heart} onClick={toggleStar} aria-pressed={starred} className="aria-pressed:text-foreground aria-pressed:[&_svg]:fill-current" />
      <Tool label="Lyrics" icon={Captions} onClick={() => onToggle("lyrics")} aria-expanded={panel === "lyrics"} className="max-xl:hidden" />
      <Tool label="Queue" icon={ListMusic} onClick={() => onToggle("queue")} aria-expanded={panel === "queue"} />
      <Tool label="Open full player" icon={Maximize2} onClick={open} />
      <span className={cn(SEPARATOR, "mx-2 max-xl:hidden")} />
    </>
  );
}

function Queue() {
  const { state: { queue }, end } = useReverbSession();
  const length = formatTime(queue.reduce((sum, { song }) => sum + song.duration, 0));
  return (
    <Rise
      label="Queue"
      detail={`${queue.length} ${queue.length === 1 ? "track" : "tracks"} · ${length}`}
      actions={
        <>
          <span className="-my-1 flex [&_button]:size-6 [&_svg]:size-3.5"><QueueModes /></span>
          <RiseAction onClick={end} title="Stop playback and clear the queue">Clear</RiseAction>
        </>
      }
      className="right-6 max-h-[min(34rem,calc(100dvh-9rem))] w-[400px]"
    >
      <QueueList covers />
    </Rise>
  );
}

interface ToolProps extends React.ComponentProps<"button"> {
  label: string;
  icon: LucideIcon;
}

function Tool({ label, icon: Icon, className, ...props }: ToolProps) {
  return (
    <button aria-label={label} title={label} className={cn(TOOL, className)} {...props}>
      <Icon className="size-[18px] stroke-[1.75]" />
    </button>
  );
}
