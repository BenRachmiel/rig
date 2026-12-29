"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { ListeningRange } from "@/lib/listening";
import { longDate } from "@/lib/listening-format";
import type { Snapshot } from "@/types/public-stats";
import { Artwork } from "./artwork";
import { ListeningDashboard } from "./listening-dashboard";
import { RangeTabs } from "./range-tabs";

export interface PublicViewProps {
  name: string;
  asOf: string;
  snapshot: Snapshot;
  initialRange?: ListeningRange;
  /** What the name is set in: not a heading where the view is only a preview. */
  nameAs?: "h1" | "p";
}

const never = () => () => {};

/**
 * The listening view as somebody else sees it, from a snapshot alone: nothing in it may ask rig for
 * anything. Also the preview of it.
 */
export function PublicView({ name, asOf, snapshot, initialRange = "30d", nameAs: Name = "h1" }: PublicViewProps) {
  const [range, setRange] = useState(initialRange);
  const artwork = useMemo(
    () => ({
      playable: false,
      coverUrl: (id: string) => snapshot.covers[id],
      artistPhotos: async () => new Map(Object.entries(snapshot.photos)),
      placesOn: async () => new Map(Object.entries(snapshot.places)),
    }),
    [snapshot],
  );
  // Drawn in the browser only: the charts need its sizes, and the server is spared the work
  const mounted = useSyncExternalStore(never, () => true, () => false);

  return (
    <Artwork value={artwork}>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Name className="text-xl font-semibold tracking-tight break-words">{name}</Name>
          <p className="text-sm text-muted-foreground">Listening, as of {longDate(asOf)}</p>
        </div>
        <RangeTabs value={range} onChange={setRange} />
      </div>
      {mounted ? <ListeningDashboard key={range} stats={snapshot.ranges[range]} /> : <Skeleton className="h-64" />}
    </Artwork>
  );
}
