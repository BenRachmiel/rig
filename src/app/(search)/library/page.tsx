"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArtistsList } from "@/components/library/artists-list";
import { ALBUM_GRID, AlbumTile } from "@/components/library/album-tile";
import { PlaylistGrid } from "@/components/playlists/playlist-grid";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { reverbApi } from "@/lib/reverb-api";
import * as libraryApi from "@/lib/library-api";
import { EMPTY_LIST, useLibraryStore, type AlbumSort, type LibraryView } from "@/stores/library-store";
import type { LibraryEntry } from "@/types/api";

const VIEWS: { value: LibraryView; label: string }[] = [
  { value: "newest", label: "Recent" },
  { value: "alphabeticalByArtist", label: "A–Z" },
  { value: "artists", label: "Artists" },
  { value: "playlists", label: "Playlists" },
];

export default function LibraryPage() {
  const view = useLibraryStore((s) => s.view);
  const setView = useLibraryStore((s) => s.setView);
  const artistFilter = useLibraryStore((s) => s.artistFilter);
  const setArtistFilter = useLibraryStore((s) => s.setArtistFilter);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="tablist">
          {VIEWS.map(({ value, label }) => (
            <Button
              key={value}
              role="tab"
              aria-selected={view === value}
              variant={view === value ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:min-h-11 px-3 sm:px-4"
              onClick={() => setView(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        {view === "artists" && (
          <Input
            value={artistFilter}
            onChange={(e) => setArtistFilter(e.target.value)}
            placeholder="Filter artists..."
            aria-label="Filter artists"
            className="sm:w-56"
          />
        )}
      </div>
      {view === "artists" ? <Artists filter={artistFilter} /> : view === "playlists" ? <PlaylistGrid /> : <Albums sort={view} />}
    </>
  );
}

function Albums({ sort }: { sort: AlbumSort }) {
  const { albums, done, loading, error } = useLibraryStore((s) => s.lists[sort] ?? EMPTY_LIST);

  useEffect(() => {
    useLibraryStore.getState().refresh(sort);
  }, [sort]);

  return (
    <>
      <div className={ALBUM_GRID}>
        {albums.map((a) => (
          <AlbumTile key={a.id} album={a} />
        ))}
        {loading && albums.length === 0 &&
          Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="aspect-square rounded-lg" />)}
      </div>

      {error && <p className="text-sm text-destructive text-center">{error}</p>}
      {!loading && !error && done && albums.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8">No albums yet</p>
      )}
      {!done && (albums.length > 0 || error) && (
        <Button
          variant="outline"
          className="self-center pointer-coarse:min-h-11 px-6"
          disabled={loading}
          onClick={() => useLibraryStore.getState().loadMore(sort)}
        >
          {loading ? "Loading…" : "Load more"}
        </Button>
      )}
    </>
  );
}

function Artists({ filter }: { filter: string }) {
  const [artists, setArtists] = useState<LibraryEntry[] | null>(null);
  const [photos, setPhotos] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The list is just as usable without them
    reverbApi.artistPhotos().then(setPhotos, (e) => console.warn("no artist photos", e));
    libraryApi.browse("").then(
      (r) => setArtists(r.entries.filter((e) => e.type === "directory")),
      (e) => setError(e instanceof Error ? e.message : "Could not load artists"),
    );
  }, []);

  if (error) return <p className="text-sm text-destructive text-center">{error}</p>;
  return <ArtistsList artists={artists} filter={filter} photos={photos} />;
}
