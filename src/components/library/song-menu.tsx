"use client";

import { useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { Disc3, Heart, ListEnd, ListPlus, ListStart, MicVocal, MoreHorizontal, Play, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ContextMenu } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useFavorite } from "@/hooks/use-favorite";
import { useRating } from "@/hooks/use-rating";
import type { Annotation } from "@/app/reverb/reducer";
import { songLinks } from "@/lib/album-path";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";

/** Fetches the songs only once a menu is opened on them. */
export type LoadSongs = () => Promise<SongID3[]>;

/** An album's songs, or the one at `index`, for a place that knows only names. */
export const songsOf = (artist: string, album: string, index?: number): LoadSongs => async () => {
  const songs = (await reverbApi.findAlbum(artist, album))?.song;
  const wanted = index === undefined ? songs : songs?.slice(index, index + 1);
  if (!wanted?.length) throw new Error(`"${album}" is not indexed yet`);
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
  const { state, dispatch, enqueue, playSongs } = useReverbSession();
  const addToPlaylist = useNavStore((s) => s.addToPlaylist);
  const [first, setFirst] = useState<SongID3 | null>(null);
  const load = useEffectEvent(() => songs());
  useEffect(() => {
    let current = true;
    load().then(
      ([song]) => { if (current) setFirst(song); },
      // Whatever is chosen asks again, and says so if that fails too
      (e) => console.warn("no details for the menu", e),
    );
    return () => { current = false; };
  }, []);

  const annotate = (songId: string, change: Annotation) => dispatch({ type: "ANNOTATE", songId, change });
  const [starred, toggleStar] = useFavorite(first, state.annotations, annotate);
  const [rating, rate] = useRating(first, state.annotations, annotate);
  const links = first && songLinks(first);

  const add = (next: boolean) =>
    songs().then((found) => {
      const playing = enqueue(found, next);
      toast.success(playing ? "Playing" : next ? "Playing next" : "Added to the queue", { id: "queue" });
    }, reportError("Could not add to the queue"));

  return (
    <>
      {!album && (
        <>
          <DropdownMenuGroup className="flex justify-between" aria-label="Rating">
            {STARS.map((star) => (
              <DropdownMenuItem
                key={star}
                className="justify-center px-2.5 pointer-coarse:min-h-11"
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
      <DropdownMenuItem className={ITEM} onClick={play ?? (() => songs().then((found) => playSongs(found), reportError("Could not play it")))}>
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
      <DropdownMenuItem className={ITEM} onClick={() => addToPlaylist(songs)}>
        <ListPlus />
        Add to playlist…
      </DropdownMenuItem>
      {!album && (
        <DropdownMenuItem
          className={ITEM}
          disabled={!first}
          onClick={() => {
            toggleStar();
            toast.success(starred ? "Removed from favorites" : "Added to favorites", { id: "favorite" });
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

/** The menu behind a button, for those who would not think of pressing longer. */
export function SongMenu({ title, ...items }: MenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground pointer-coarse:size-11" aria-label={`More for ${title}`} />}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      {/* React hands what happens in here to the row around it too, whose own menu a long press would open */}
      <DropdownMenuContent align="end" className="w-60" aria-label={title} onTouchStart={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
        <SongMenuItems {...items} />
      </DropdownMenuContent>
    </DropdownMenu>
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
