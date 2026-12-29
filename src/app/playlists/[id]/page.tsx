"use client";

import { use, useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import type { QueueItem } from "@/app/reverb/reducer";
import { NameForm } from "@/components/playlists/name-form";
import { SongPage } from "@/components/playlists/song-page";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useLoaded } from "@/hooks/use-loaded";
import { useMe } from "@/hooks/use-me";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import type { Playlist } from "@/types/api";

const ACTION = "rounded-full pointer-coarse:size-11";

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const load = useCallback(() => reverbApi.getPlaylist(decodeURIComponent(id)), [id]);
  const { data, error } = useLoaded(load);
  if (error) return <p className="page text-sm text-destructive">{error}</p>;
  if (!data) return <div className="page"><Skeleton className="h-56 rounded-lg" /></div>;
  return <Songs key={data.id} playlist={data} />;
}

function Songs({ playlist }: { playlist: Playlist }) {
  const router = useRouter();
  const mine = useMe()?.username === playlist.owner;
  const [name, setName] = useState(playlist.name);
  const [items, setItems] = useState<QueueItem[]>(() => playlist.entry.map((song, key) => ({ key, song })));
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  /** Saves go one after the other, so that the last change is the one that stays. */
  const saving = useRef(Promise.resolve());

  const change = (next: QueueItem[]) => {
    const before = items;
    setItems(next);
    saving.current = saving.current
      .then(() => reverbApi.setPlaylistSongs(playlist.id, next.map((i) => i.song.id)))
      .catch((e) => {
        setItems(before);
        reportError("Could not save the playlist")(e);
      });
  };
  const move = (key: number, before: number | null) => {
    const item = items.find((i) => i.key === key)!;
    const rest = items.filter((i) => i !== item);
    const at = before === null ? rest.length : rest.findIndex((i) => i.key === before);
    change([...rest.slice(0, at), item, ...rest.slice(at)]);
  };

  return (
    <>
      <SongPage
        title={name}
        kind={mine ? "Playlist" : `Playlist by ${playlist.owner}`}
        items={items}
        empty="No songs yet. Pick Add to playlist from the menu of a song or an album."
        onRemove={mine ? (key) => change(items.filter((i) => i.key !== key)) : undefined}
        onMove={mine ? move : undefined}
        actions={mine && (
          <>
            <Button variant="ghost" size="icon" className={ACTION} onClick={() => setDialog("rename")} aria-label="Rename" title="Rename">
              <Pencil />
            </Button>
            <Button variant="ghost" size="icon" className={ACTION} onClick={() => setDialog("delete")} aria-label="Delete" title="Delete">
              <Trash2 />
            </Button>
          </>
        )}
      />
      <Dialog open={dialog === "rename"} onOpenChange={() => setDialog(null)}>
        <DialogContent>
          <DialogTitle>Rename playlist</DialogTitle>
          <NameForm
            label="Name"
            initial={name}
            action="Rename"
            onSubmit={(to) => reverbApi.renamePlaylist(playlist.id, to).then(() => {
              setName(to);
              setDialog(null);
            }, reportError("Could not rename the playlist"))}
          />
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={() => setDialog(null)}
        title="Delete playlist"
        description={`Delete "${name}"? The songs stay in the library.`}
        confirmLabel="Delete"
        onConfirm={() => reverbApi.deletePlaylist(playlist.id).then(() => router.push("/library"), reportError("Could not delete the playlist"))}
      />
    </>
  );
}
