"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { MB_ARTIST } from "@/components/library/credits";
import { Button } from "@/components/ui/button";
import { useReverbSession } from "@/contexts/reverb-session-context";
import type { Located } from "@/hooks/use-connections";
import { useArtistAlbums } from "@/hooks/use-tracks";
import { libraryHref } from "@/lib/album-path";

const PHOTO_PX = 96;
/** Big bands have long lists of past members. */
const SHOWN = 12;

export function Connections({ connections }: { connections: Located[] }) {
  if (!connections.length) return null;
  const here = connections.filter((c) => c.folder);
  const elsewhere = connections.filter((c) => !c.folder).slice(0, SHOWN);

  return (
    <section id="connections" className="flex scroll-mt-4 flex-col gap-3" aria-label="Connections">
      <h2 className="text-lg font-semibold">
        Connections <span className="ml-1 text-xs font-normal text-muted-foreground">from MusicBrainz</span>
      </h2>
      {here.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {here.map((c) => <Card key={c.mbid} connection={c} folder={c.folder!} />)}
        </ul>
      )}
      {elsewhere.length > 0 && (
        <>
          {here.length > 0 && <p className="text-xs text-muted-foreground">Not in your library</p>}
          <ul className="flex flex-wrap gap-2">
            {elsewhere.map((c) => (
              <li key={c.mbid}>
                <a href={MB_ARTIST + c.mbid} target="_blank" rel="noreferrer" className="flex items-baseline gap-2 rounded-full border px-3 py-1.5 text-sm hover:bg-accent pointer-coarse:py-3">
                  {c.name}
                  <span className="text-xs text-muted-foreground">{c.why}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Card({ connection, folder }: { connection: Located; folder: string }) {
  const { loadAlbum } = useReverbSession();
  const albums = useArtistAlbums(folder);
  // Newest of theirs that can be played
  const newest = albums.find((a) => a.indexed)?.indexed;

  return (
    <li className="flex items-center gap-3 rounded-lg border p-3">
      <Link href={libraryHref(folder)} className="group flex min-w-0 flex-1 items-center gap-3">
        <ArtistPhoto coverArt={newest?.coverArt} px={PHOTO_PX} className="size-12" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium group-hover:underline">{connection.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{connection.why}</span>
        </span>
      </Link>
      {newest && (
        <Button size="icon" variant="outline" className="rounded-full pointer-coarse:size-11" onClick={() => loadAlbum(newest.artist, newest.name, 0)} aria-label={`Play ${connection.name}`}>
          <Play className="fill-current" />
        </Button>
      )}
    </li>
  );
}
