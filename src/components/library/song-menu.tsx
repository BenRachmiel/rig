"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Disc3, Heart, ListEnd, ListPlus, ListStart, MicVocal, MoreHorizontal, Play, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ContextMenu } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useRating } from "@/hooks/use-rating";
import { songLinks } from "@/lib/album-path";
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

interface ItemsProps {
  songs: LoadSongs;
  /** They are an album's, which has no stars or favorite of its own. */
  album?: boolean;
  /** Shown on the album's own page. */
  onAlbumPage?: boolean;
  /** What a click on the song does, so that the rest of its list follows. Without it, only these songs play. */
  play?: () => void;
}

const ITEM = "pointer-coarse:min-h-11";
const STARS = [1, 2, 3, 4, 5];

/** What can be done with a song, or with all of an album's. */
export function SongMenuItems({ songs, album, onAlbumPage, play }: ItemsProps) {
  const { enqueue, playSongs } = useReverbSession();
  const addToPlaylist = useNavStore((s) => s.addToPlaylist);
  // As the menu was opened: the track that is on can change under it
  const [load] = useState(() => songs);
  const [found, setFound] = useState<SongID3[] | null>(null);
  useEffect(() => {
    let current = true;
    load().then(
      (all) => { if (current) setFound(all); },
      // Whatever is chosen asks again, and says so if that fails too
      (e) => console.warn("no details for the menu", e),
    );
    return () => { current = false; };
  }, [load]);

  const get: LoadSongs = async () => found ?? load();
  const first = found?.[0];
  const [starred, toggleStar] = useFavorite(first);
  const [rating, rate] = useRating(first);
  const links = first && songLinks(first);

  const add = (next: boolean) =>
    get().then((all) => {
      const playing = enqueue(all, next);
      toast.success(playing ? "Playing" : next ? "Playing next" : "Added to the queue", { id: "queue" });
    }, reportError("Could not add to the queue"));

  return (
    <>
      {!album && (
        <>
          <DropdownMenuGroup className="flex justify-between" aria-label={rating ? `Rating, ${rating} of 5` : "Rating"}>
            {STARS.map((star) => (
              <DropdownMenuItem
                key={star}
                className={cn(ITEM, "justify-center px-2.5")}
                disabled={!first}
                onClick={() => rate(star === rating ? 0 : star)}
                aria-label={star === rating ? "Remove the rating" : `Rate ${star} ${star === 1 ? "star" : "stars"}`}
              >
                <Star className={cn("size-5", star <= rating ? "fill-current" : "text-muted-foreground/60")} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem className={ITEM} onClick={play ?? (() => get().then((all) => playSongs(all), reportError("Could not play it")))}>
        <Play />
        Play
      </DropdownMenuItem>
      <DropdownMenuItem className={ITEM} onClick={() => add(true)}>
        <ListStart />
        Play next
      </DropdownMenuItem>
      <DropdownMenuItem className={ITEM} onClick={() => add(false)}>
        <ListEnd />
        Add to queue
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem className={ITEM} onClick={() => addToPlaylist(get)}>
        <ListPlus />
        Add to playlist…
      </DropdownMenuItem>
      {!album && (
        <DropdownMenuItem
          className={ITEM}
          disabled={!first}
          onClick={async () => {
            if (await toggleStar()) toast.success(starred ? "Removed from favorites" : "Added to favorites", { id: "favorite" });
          }}
        >
          <Heart className={cn(starred && "fill-current")} />
          {starred ? "Remove from favorites" : "Add to favorites"}
        </DropdownMenuItem>
      )}
      {!onAlbumPage && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem className={ITEM} disabled={!links} render={links ? <Link href={links.album} /> : undefined}>
            <Disc3 />
            View album
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} disabled={!links} render={links ? <Link href={links.artist} /> : undefined}>
            <MicVocal />
            View artist
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

interface MenuProps extends ItemsProps {
  title: string;
}

interface SongMenuProps extends MenuProps {
  className?: string;
  /** More entries, after the song's. */
  children?: React.ReactNode;
}

/** The menu behind a button, for those who would not think of pressing longer. */
export function SongMenu({ title, className, children, ...items }: SongMenuProps) {
  return (
    // React hands what happens in the menu to the row around it too, whose own menu a long press would open
    <span className="contents" onTouchStart={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon" className={cn("shrink-0 text-muted-foreground pointer-coarse:size-11", className)} aria-label={`More for ${title}`} />}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60" aria-label={title}>
          <SongMenuItems {...items} />
          {children}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

/** Opens the same menu at a right click or a long press anywhere on what it holds. */
export function SongContextMenu({ title, children, ...items }: MenuProps & { children: React.ReactElement<{ className?: string }> }) {
  return (
    <ContextMenu trigger={children}>
      <DropdownMenuContent className="w-60" aria-label={title}>
        <SongMenuItems {...items} />
      </DropdownMenuContent>
    </ContextMenu>
  );
}
