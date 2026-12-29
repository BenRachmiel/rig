"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Disc3, Heart, ListEnd, ListMusic, ListPlus, ListStart, MoreHorizontal, Pause, Play, Shuffle, Star, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, MENU_ROW } from "@/components/ui/dropdown-menu";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useRating } from "@/hooks/use-rating";
import { artistFolderOf, libraryHref, songLinks } from "@/lib/album-path";
import { loadArtist, loadTracks } from "@/lib/artist-albums";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";

/** Fetches the songs only once a menu is opened on them. */
export type LoadSongs = () => Promise<SongID3[]>;

/** The songs of an album, or the one with `songId`, by preamp's ids. */
export const songsIn = (albumId: string, songId?: string): LoadSongs => async () => {
  const { song } = await reverbApi.getAlbum(albumId);
  return songId ? song.filter((s) => s.id === songId) : song;
};

/** The same for a place that knows only names, and the song by its file, whose path in preamp ends the same. */
export const songsOf = (artist: string, album: string, path?: string): LoadSongs => async () => {
  const songs = (await reverbApi.findAlbum(artist, album))?.song;
  const wanted = path === undefined ? songs : songs?.filter((s) => `/${s.path}`.endsWith(`/${path}`));
  if (!wanted?.length) throw new Error(`"${path ?? album}" is not indexed yet`);
  return wanted;
};

export interface Thing {
  /** What it is: a song unless it says otherwise. */
  kind?: "song" | "album" | "artist" | "playlist";
  title: string;
  /** Its own, in order. */
  songs: LoadSongs;
  /** The page of an artist or a playlist. Those of a song and an album follow from the songs. */
  href?: string;
  /** Shown on its own page, or a song on its album's, which needs no way there. */
  here?: boolean;
  /** What a click on the song does, so that the rest of its list follows. Without it, only these songs play. */
  play?: () => void;
  /** It is sounding, and `play` pauses it. */
  playing?: boolean;
}

export const albumMenu = (id: string, title: string) => ({ kind: "album" as const, title, songs: songsIn(id) });

/** By the name of an artist, or of their folder. */
export const artistMenu = (name: string) => ({
  kind: "artist" as const,
  title: name,
  href: libraryHref(name),
  songs: async () => (await loadTracks((await loadArtist(name)).albums)).map((t) => t.song),
});

const STARS = [1, 2, 3, 4, 5];
/** Where a line leads, at its end. */
const TRAILING = "ml-auto min-w-0 truncate text-xs text-muted-foreground pointer-coarse:text-[12.5px]";

/** What can be done with a song, or with all of an album's, an artist's or a playlist's. */
function SongMenuItems({ kind = "song", title, songs, href, here, play, playing }: Thing) {
  const { enqueue, playSongs } = useReverbSession();
  const addToPlaylist = useNavStore((s) => s.addToPlaylist);
  // As the menu was opened: the track that is on can change under it
  const [load] = useState(() => songs);
  const [found, setFound] = useState<SongID3[] | null>(null);
  const song = kind === "song";
  // An artist or a playlist can be hundreds of songs, and nothing in their menu needs them before it is chosen
  const early = song || kind === "album";
  useEffect(() => {
    if (!early) return;
    let current = true;
    load().then(
      (all) => { if (current) setFound(all); },
      // Whatever is chosen asks again, and says so if that fails too
      (e) => console.warn("no details for the menu", e),
    );
    return () => { current = false; };
  }, [load, early]);

  const get: LoadSongs = async () => {
    const all = found ?? (await load());
    if (!all.length) throw new Error(`There are no songs in ${title}`);
    return all;
  };
  const first = found?.[0];
  const [starred, toggleStar] = useFavorite(song ? first : undefined);
  const [rating, rate] = useRating(song ? first : undefined);
  const links = first && songLinks(first);

  const start = (options?: { shuffle: boolean }) => get().then((all) => playSongs(all, options), reportError("Could not play it"));
  const add = (next: boolean) =>
    get().then((all) => {
      const playing = enqueue(all, next);
      toast.success(playing ? "Playing" : next ? "Playing next" : "Added to the queue", { id: "queue" });
    }, reportError("Could not add to the queue"));
  const view = (what: string, Icon: typeof User, to?: string, name?: string) => (
    <DropdownMenuItem disabled={!to} render={to ? <Link href={to} /> : undefined}>
      <Icon />
      <span className="shrink-0">View {what}</span>
      {name && <span className={TRAILING}>{name}</span>}
    </DropdownMenuItem>
  );

  return (
    <>
      <DropdownMenuItem onClick={play ?? (() => start())}>
        {playing ? <Pause /> : <Play />}
        {playing ? "Pause" : "Play"}
      </DropdownMenuItem>
      {!early && (
        <DropdownMenuItem onClick={() => start({ shuffle: true })}>
          <Shuffle />
          Shuffle
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => add(true)}>
        <ListStart />
        Play next
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => add(false)}>
        <ListEnd />
        Add to queue
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => addToPlaylist(get)}>
        <ListPlus />
        Add to playlist
        <ChevronRight className="ml-auto size-3 pointer-coarse:size-3.5" />
      </DropdownMenuItem>
      {song && (
        <>
          <DropdownMenuItem
            disabled={!first}
            onClick={async () => {
              if (await toggleStar()) toast.success(starred ? "Removed from favorites" : "Added to favorites", { id: "favorite" });
            }}
          >
            <Heart className={cn(starred && "fill-current")} />
            {starred ? "Remove from favorites" : "Favorite"}
          </DropdownMenuItem>
          <DropdownMenuGroup className={cn(MENU_ROW, "pr-1 pointer-coarse:pr-0.5")} aria-label={rating ? `Rating, ${rating} of 5` : "Rating"}>
            <Star />
            Rate
            <span className="ml-auto flex min-w-0">
              {STARS.map((star) => (
                <DropdownMenuItem
                  key={star}
                  className="w-6.5 min-w-0 shrink justify-center px-0 pointer-coarse:w-11 pointer-coarse:px-0"
                  disabled={!first}
                  onClick={() => rate(star === rating ? 0 : star)}
                  aria-label={star === rating ? "Remove the rating" : `Rate ${star} ${star === 1 ? "star" : "stars"}`}
                >
                  <Star className={cn("size-[15px] pointer-coarse:size-[19px]", star <= rating && "fill-current text-foreground!")} />
                </DropdownMenuItem>
              ))}
            </span>
          </DropdownMenuGroup>
        </>
      )}
      {(early || !here) && <DropdownMenuSeparator />}
      {song && !here && view("album", Disc3, links?.album, first?.album)}
      {early && view("artist", User, links?.artist, first && artistFolderOf(first))}
      {!early && !here && view(kind, kind === "artist" ? User : ListMusic, href)}
    </>
  );
}

/** As wide as the console on a phone. */
const WIDTH = "w-62 max-w-lg max-[861px]:pointer-coarse:w-[calc(100vw-1.5rem)]";

const nameOf = ({ kind = "song", title }: Thing) => <>{kind}<span className="text-muted-foreground"> · {title}</span></>;

interface SongMenuProps extends Thing {
  className?: string;
  /** More entries, after its own. */
  children?: React.ReactNode;
}

/** The menu behind a button, for those who would not think of pressing longer. */
export function SongMenu({ className, children, ...thing }: SongMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className={cn("shrink-0 text-muted-foreground pointer-coarse:size-11", className)} aria-label={`More for ${thing.title}`} />}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={WIDTH} label={nameOf(thing)} aria-label={thing.title}>
        <SongMenuItems {...thing} />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opens the same menu at a right click or a long press anywhere on what it holds. */
export function SongContextMenu({ children, ...thing }: Thing & { children: React.ReactElement<{ className?: string }> }) {
  return (
    <ContextMenu trigger={children}>
      <ContextMenuContent className={WIDTH} label={nameOf(thing)} aria-label={thing.title}>
        <SongMenuItems {...thing} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
