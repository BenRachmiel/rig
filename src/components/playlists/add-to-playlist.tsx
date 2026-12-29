"use client";

import { useState } from "react";
import { ListMusic } from "lucide-react";
import { toast } from "sonner";
import { NameForm } from "@/components/playlists/name-form";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLoaded } from "@/hooks/use-loaded";
import { useMe } from "@/hooks/use-me";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { useNavStore } from "@/stores/nav-store";

/** Choose a playlist for songs, or make one. Opened from the song menus, which close before it. */
export function AddToPlaylist() {
  const adding = useNavStore((s) => s.adding);
  const done = useNavStore((s) => s.doneAdding);
  return (
    <Dialog open={adding !== null} onOpenChange={(open) => !open && done()}>
      <DialogContent>
        <DialogTitle>Add to playlist</DialogTitle>
        {adding && <Choices songs={adding} onDone={done} />}
      </DialogContent>
    </Dialog>
  );
}

function Choices({ songs, onDone }: { songs: NonNullable<ReturnType<typeof useNavStore.getState>["adding"]>; onDone: () => void }) {
  const me = useMe();
  const { data: playlists, error } = useLoaded(reverbApi.getPlaylists);
  const [busy, setBusy] = useState(false);
  const add = async (name: string, to: (ids: string[]) => Promise<void>) => {
    setBusy(true);
    try {
      const ids = (await songs()).map((s) => s.id);
      await to(ids);
      useNavStore.getState().playlistEdited();
      toast.success(`Added ${ids.length === 1 ? "1 song" : `${ids.length} songs`} to ${name}`, { id: "playlist" });
      onDone();
    } catch (e) {
      setBusy(false);
      reportError(`Could not add to ${name}`)(e);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" aria-busy={busy}>
      <NameForm label="New playlist" action="Create" busy={busy} onSubmit={(name) => add(name, (ids) => reverbApi.createPlaylist(name, ids))} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <ul className="max-h-[50dvh] overflow-y-auto border-t">
        {playlists?.filter((p) => p.owner === me?.username).map((p) => (
          <li key={p.id} className="border-b">
            <button
              disabled={busy}
              onClick={() => add(p.name, (ids) => reverbApi.addToPlaylist(p.id, ids))}
              className="flex min-h-11 w-full items-center gap-3 px-2 text-left transition-colors hover:bg-accent disabled:opacity-50"
            >
              <ListMusic className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{p.songCount}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
