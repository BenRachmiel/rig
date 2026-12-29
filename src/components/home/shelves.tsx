"use client";

import { AlbumTile } from "@/components/library/album-tile";
import { FavoritesTile, PlaylistTile } from "@/components/playlists/playlist-tile";
import { useMe } from "@/hooks/use-me";
import { Skeleton } from "@/components/ui/skeleton";
import { pickDecade } from "@/lib/decade";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import type { AlbumSummary } from "@/types/api";
import { useLoaded } from "@/hooks/use-loaded";

const SHELF_SIZE = 12;

const loadRecent = () => reverbApi.getAlbumList("recent", SHELF_SIZE);
const loadDecade = () => pickDecade(SHELF_SIZE);
const loadNewest = () => reverbApi.getAlbumList("newest", SHELF_SIZE);

const ITEM = "w-36 shrink-0 snap-start md:w-auto";
/** A swipeable row on phones; on wider screens, as many as fit one or two grid rows. */
const ROW = "flex gap-3 overflow-x-auto snap-x -mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible md:max-lg:gap-y-5 md:max-lg:[&>*:nth-child(n+9)]:hidden lg:[&>*:nth-child(n+7)]:hidden";
const HEADING = "text-xs font-medium uppercase tracking-wider text-muted-foreground";

function Shelf({ title, albums, error }: { title: string; albums?: AlbumSummary[]; error?: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={HEADING}>{title}</h2>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : albums?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No albums yet</p>
      ) : (
        <div className={ROW}>
          {albums
            ? albums.map((a) => (
                <div key={a.id} className={ITEM}>
                  <AlbumTile album={a} />
                </div>
              ))
            : Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className={cn(ITEM, "aspect-square rounded-lg")} />
              ))}
        </div>
      )}
    </section>
  );
}

/** Albums played lately; absent until there are some. */
export function JumpBackIn() {
  const { data } = useLoaded(loadRecent);
  return data?.length ? <Shelf title="Jump back in" albums={data} /> : null;
}

/** Favorites and playlists; absent until there are some. */
export function YourPlaylists() {
  const me = useMe();
  const favorites = useLoaded(reverbApi.getFavorites).data;
  const playlists = useLoaded(reverbApi.getPlaylists).data?.slice(0, SHELF_SIZE);
  if (!favorites?.length && !playlists?.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className={HEADING}>Your playlists</h2>
      <div className={ROW}>
        {!!favorites?.length && <div className={ITEM}><FavoritesTile songs={favorites} /></div>}
        {playlists?.map((p) => <div key={p.id} className={ITEM}><PlaylistTile playlist={p} mine={p.owner === me?.username} /></div>)}
      </div>
    </section>
  );
}

export function FromADecade() {
  const { data } = useLoaded(loadDecade);
  return data ? <Shelf title={`From the ${data.decade}s`} albums={data.albums} /> : null;
}

export function RecentlyAdded() {
  const { data, error } = useLoaded(loadNewest);
  return <Shelf title="Recently added" albums={data} error={error} />;
}
