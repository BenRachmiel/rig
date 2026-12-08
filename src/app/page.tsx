"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Headphones } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlbumTile } from "@/components/library/album-tile";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import type { AlbumSummary } from "@/types/api";

const SHELF_SIZE = 12;

export default function Home() {
  return (
    <div className="max-w-6xl mx-auto px-4 py-4 md:px-6 md:py-6 flex flex-col gap-8">
      <Shelf title="Recently added" type="newest" />
      <Shelf title="Random picks" type="random" />
      <Link
        href="/reverb"
        className={cn(buttonVariants({ size: "lg" }), "self-center h-11 px-6 gap-2")}
      >
        <Headphones className="size-4" />
        Start Reverb
      </Link>
    </div>
  );
}

/** A swipeable row on phones; on wider screens, as many as fit one or two grid rows. */
function Shelf({ title, type }: { title: string; type: "newest" | "random" }) {
  const [albums, setAlbums] = useState<AlbumSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    reverbApi
      .getAlbumList(type, SHELF_SIZE)
      .then(setAlbums)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load albums"));
  }, [type]);

  const item = "w-36 shrink-0 snap-start md:w-auto";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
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
