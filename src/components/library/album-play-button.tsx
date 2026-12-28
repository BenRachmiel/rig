"use client";

import { Loader2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sameAlbum, useReverbSession, type AlbumName } from "@/contexts/reverb-session-context";
import { cn } from "@/lib/utils";
import { usePlaybackStore } from "@/stores/playback-store";

type Props = Omit<React.ComponentProps<typeof Button>, "onClick" | "children"> & {
  album: AlbumName;
  /** What a screen reader calls it, when not the album. */
  title?: string;
  /** Say Play or Pause beside the icon. */
  text?: boolean;
};

/** Plays an album, and pauses it while it is on. */
export function AlbumPlayButton({ album, title = album.name, text, className, ...props }: Props) {
  const { state, pending, loadAlbum } = useReverbSession();
  const playing = usePlaybackStore((s) => s.wantsPlay);
  const loading = sameAlbum(pending, album);
  const on = !loading && state.phase === "album" && sameAlbum(state.album, album) && playing;
  const Icon = loading ? Loader2 : on ? Pause : Play;
  const verb = on ? "Pause" : "Play";

  return (
    <Button {...props} className={className} onClick={() => loadAlbum(album.artist, album.name)} aria-label={`${verb} ${title}`} aria-busy={loading || undefined}>
      <Icon className={cn(loading ? "animate-spin" : "fill-current", text && "mr-1.5 h-3.5 w-3.5")} />
      {text && verb}
    </Button>
  );
}
