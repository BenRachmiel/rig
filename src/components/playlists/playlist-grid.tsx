"use client";

import { useCallback, useState } from "react";
import { ALBUM_GRID } from "@/components/library/album-tile";
import { NameForm } from "@/components/playlists/name-form";
import { FavoritesTile, PlaylistTile } from "@/components/playlists/playlist-tile";
import { useLoaded } from "@/hooks/use-loaded";
import { useMe } from "@/hooks/use-me";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";
import { useNavStore } from "@/stores/nav-store";

/** Favorites and every playlist, in the library. */
export function PlaylistGrid() {
  const me = useMe();
  const edits = useNavStore((s) => s.playlistEdits);
  const [busy, setBusy] = useState(false);
  // A new function asks again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => reverbApi.getPlaylists(), [edits]);
  const { data: playlists, error } = useLoaded(load);
  const favorites = useLoaded(reverbApi.getFavorites).data;
  const create = (name: string) => {
    setBusy(true);
    reverbApi
      .createPlaylist(name)
      .then(useNavStore.getState().playlistEdited, reportError("Could not create the playlist"))
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="sm:max-w-sm">
        <NameForm
          key={edits}
          label="New playlist"
          action="Create"
          busy={busy}
          onSubmit={create}
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className={ALBUM_GRID}>
        <FavoritesTile songs={favorites ?? []} />
        {playlists?.map((p) => <PlaylistTile key={p.id} playlist={p} mine={p.owner === me?.username} />)}
      </div>
    </div>
  );
}
