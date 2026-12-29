"use client";

import Link from "next/link";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { AlbumPlayButton } from "@/components/library/album-play-button";
import { artistMenu, SongContextMenu } from "@/components/library/song-menu";
import type { Located } from "@/lib/similar";
import { useArtistAlbums } from "@/hooks/use-tracks";
import { libraryHref } from "@/lib/album-path";
import { musicBrainzArtistUrl } from "@/lib/links";

const PHOTO_PX = 96;
/** Big bands have long lists of past members. */
const SHOWN = 12;

interface RelatedArtistsProps {
  id: string;
  title: string;
  /** Who says they are related. */
  source: string;
  artists: Located[];
}

/** Other artists: bright, to open and play, when the library has them, and faint when it does not. */
export function RelatedArtists({ id, title, source, artists }: RelatedArtistsProps) {
  if (!artists.length) return null;
  const here = artists.filter((c) => c.folder);
  const elsewhere = artists.filter((c) => !c.folder).slice(0, SHOWN);

  return (
    <section id={id} className="flex scroll-mt-4 flex-col gap-3" aria-label={title}>
      <h2 className="text-lg font-semibold">
        {title} <span className="ml-1 text-xs font-normal text-muted-foreground">from {source}</span>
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
                <a href={musicBrainzArtistUrl(c.mbid)} target="_blank" rel="noreferrer" className="flex items-baseline gap-2 rounded-full border border-dashed px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:py-3">
                  {c.name}
                  {c.why && <span className="text-xs">{c.why}</span>}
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
  const albums = useArtistAlbums(folder);
  // Newest of theirs that can be played
  const newest = albums.find((a) => a.indexed)?.indexed;

  return (
    <SongContextMenu {...artistMenu(folder)}>
      <li className="flex items-center gap-3 rounded-lg border bg-card p-3">
        <Link href={libraryHref(folder)} className="group flex min-w-0 flex-1 items-center gap-3">
          <ArtistPhoto coverArt={newest?.coverArt} px={PHOTO_PX} className="size-12" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium group-hover:underline">{connection.name}</span>
            {connection.why && <span className="block truncate text-xs text-muted-foreground">{connection.why}</span>}
          </span>
        </Link>
        {newest && (
          <AlbumPlayButton album={newest} title={connection.name} size="icon" variant="outline" className="rounded-full pointer-coarse:size-11" />
        )}
      </li>
    </SongContextMenu>
  );
}
