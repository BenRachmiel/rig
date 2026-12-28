"use client";

import { AlbumTile } from "@/components/library/album-tile";
import { Skeleton } from "@/components/ui/skeleton";
import { pickDecade } from "@/lib/decade";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import type { AlbumSummary } from "@/types/api";
import { useLoaded } from "./use-loaded";

const SHELF_SIZE = 12;

const loadRecent = () => reverbApi.getAlbumList("recent", SHELF_SIZE);
const loadDecade = () => pickDecade(SHELF_SIZE);
const loadNewest = () => reverbApi.getAlbumList("newest", SHELF_SIZE);
const loadRandom = () => reverbApi.getAlbumList("random", SHELF_SIZE);

/** A swipeable row on phones; on wider screens, as many as fit one or two grid rows. */
function Shelf({ title, albums, error }: { title: string; albums?: AlbumSummary[]; error?: string }) {
  const item = "w-36 shrink-0 snap-start md:w-auto";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h2>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : albums?.length === 0 ? (
        <p className="text-sm text-muted-foreground">No albums yet</p>
      ) : (
        <div className="flex gap-3 overflow-x-auto snap-x -mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:grid md:grid-cols-4 lg:grid-cols-6 md:overflow-visible md:max-lg:gap-y-5 md:max-lg:[&>*:nth-child(n+9)]:hidden lg:[&>*:nth-child(n+7)]:hidden">
          {albums
            ? albums.map((a) => (
                <div key={a.id} className={item}>
                  <AlbumTile album={a} />
                </div>
              ))
            : Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className={cn(item, "aspect-square rounded-lg")} />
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

export function FromADecade() {
  const { data } = useLoaded(loadDecade);
  return data ? <Shelf title={`From the ${data.decade}s`} albums={data.albums} /> : null;
}

export function RecentlyAdded() {
  const { data, error } = useLoaded(loadNewest);
  return <Shelf title="Recently added" albums={data} error={error} />;
}

export function RandomPicks() {
  const { data, error } = useLoaded(loadRandom);
  return <Shelf title="Random picks" albums={data} error={error} />;
}
