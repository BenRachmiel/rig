"use client";

import { useMemo } from "react";
import { SongPage } from "@/components/playlists/song-page";
import { Skeleton } from "@/components/ui/skeleton";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useLoaded } from "@/hooks/use-loaded";
import { reportError } from "@/lib/report-error";
import { reverbApi } from "@/lib/reverb-api";

export default function FavoritesPage() {
  const { state: { annotations }, dispatch } = useReverbSession();
  const { data, error } = useLoaded(reverbApi.getFavorites);
  // Anything unmarked since, here or in the player, goes at once
  const items = useMemo(
    () => (data ?? []).map((song, key) => ({ key, song })).filter((i) => annotations[i.song.id]?.starred !== false),
    [data, annotations],
  );

  const remove = (key: number) => {
    const { id } = items.find((i) => i.key === key)!.song;
    dispatch({ type: "ANNOTATE", songId: id, change: { starred: false } });
    reverbApi.unstar(id).catch((e) => {
      dispatch({ type: "ANNOTATE", songId: id, change: { starred: true } });
      reportError("Could not change the favorite")(e);
    });
  };

  if (error) return <p className="page text-sm text-destructive">{error}</p>;
  if (!data) return <div className="page"><Skeleton className="h-56 rounded-lg" /></div>;
  return (
    <SongPage
      title="Favorites"
      kind="Songs you marked"
      favorites
      items={items}
      empty="Nothing here yet. Tap the heart in the player, or pick Add to favorites from a song's menu."
      onRemove={remove}
    />
  );
}
