"use client";

import { Heart, ListEnd, ListPlus, ListStart, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";

/** Fetches the songs only once something is to be done with them. */
export type LoadSongs = () => Promise<SongID3[]>;

/** An album's songs, or the one at `index`, for a place that knows only names. */
export const songsOf = (artist: string, album: string, index?: number): LoadSongs => async () => {
  const songs = (await reverbApi.findAlbum(artist, album))?.song;
  const wanted = index === undefined ? songs : songs?.slice(index, index + 1);
  if (!wanted?.length) throw new Error(`"${album}" is not indexed yet`);
  return wanted;
};

/** What can be done with a song, or with all of an album's, which are not favorites as such. */
export function SongMenuItems({ songs, album }: { songs: LoadSongs; album?: boolean }) {
  const { enqueue, dispatch } = useReverbSession();
  const addToPlaylist = useNavStore((s) => s.addToPlaylist);
  const favorite = async () => {
    try {
      for (const { id } of await songs()) {
        await reverbApi.star(id);
        dispatch({ type: "ANNOTATE", songId: id, change: { starred: true } });
      }
      toast.success("Added to favorites", { id: "favorite" });
    } catch (e) {
      reportError("Could not add to favorites")(e);
    }
  };
  const add = (next: boolean) =>
    songs().then((found) => {
      const playing = enqueue(found, next);
      toast.success(playing ? "Playing" : next ? "Playing next" : "Added to the queue", { id: "queue" });
    }, reportError("Could not add to the queue"));
  return (
    <>
      <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={() => add(true)}>
        <ListStart className="h-4 w-4" />
        Play next
      </DropdownMenuItem>
      <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={() => add(false)}>
        <ListEnd className="h-4 w-4" />
        Add to queue
      </DropdownMenuItem>
      <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={() => addToPlaylist(songs)}>
        <ListPlus className="h-4 w-4" />
        Add to playlist…
      </DropdownMenuItem>
      {!album && (
        <DropdownMenuItem className="pointer-coarse:min-h-11" onClick={favorite}>
          <Heart className="h-4 w-4" />
          Add to favorites
        </DropdownMenuItem>
      )}
    </>
  );
}

export function SongMenu({ title, ...items }: { songs: LoadSongs; album?: boolean; title: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground pointer-coarse:size-11" aria-label={`More for ${title}`} />}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <SongMenuItems {...items} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
