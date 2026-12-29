"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Import, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { ArtistsList } from "@/components/library/artists-list";
import { ALBUM_GRID, AlbumTile } from "@/components/library/album-tile";
import { issueCount } from "@/components/library/issue-panel";
import { LibrarySearch } from "@/components/library/library-search";
import { PlaylistGrid } from "@/components/playlists/playlist-grid";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsAdmin } from "@/hooks/use-me";
import { preampApi } from "@/lib/preamp-api";
import { reverbApi } from "@/lib/reverb-api";
import { reportError } from "@/lib/report-error";
import * as libraryApi from "@/lib/library-api";
import { cn } from "@/lib/utils";
import { EMPTY_LIST, useLibraryStore, type AlbumSort, type LibraryView } from "@/stores/library-store";
import type { ScanStatus, LibraryEntry } from "@/types/api";

const VIEWS: { value: LibraryView; label: string }[] = [
  { value: "newest", label: "Recent" },
  { value: "alphabeticalByArtist", label: "A–Z" },
  { value: "artists", label: "Artists" },
  { value: "playlists", label: "Playlists" },
];

const SCAN_POLL_MS = 2000;

export default function LibraryPage() {
  const view = useLibraryStore((s) => s.view);
  const setView = useLibraryStore((s) => s.setView);
  const [artistFilter, setArtistFilter] = useState("");
  const [issues, setIssues] = useState(0);
  const [scan, setScan] = useState<ScanStatus>({ scanning: false, count: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const admin = useIsAdmin();

  const fetchIssues = () =>
    preampApi.stats().then((s) => setIssues(issueCount(s)), reportError("Could not load library stats"));

  useEffect(() => {
    fetchIssues();
    libraryApi.scanStatus().then(setScan, reportError("Could not read scan status"));
  }, []);

  useEffect(() => {
    if (!scan.scanning) return;
    const id = setInterval(async () => {
      const s = await libraryApi.scanStatus().catch(reportError("Could not read scan status"));
      if (!s) return;
      setScan(s);
      if (!s.scanning) {
        clearInterval(id);
        toast.success(`Scan complete — ${s.count} tracks indexed`);
        fetchIssues();
        const { view, refresh } = useLibraryStore.getState();
        if (view !== "artists" && view !== "playlists") refresh(view);
      }
    }, SCAN_POLL_MS);
    return () => clearInterval(id);
  }, [scan.scanning]);

  // The app scrolls <main>, not the window, so the browser cannot restore this itself
  useLayoutEffect(() => {
    const main = rootRef.current?.closest("main");
    if (!main) return;
    main.scrollTop = useLibraryStore.getState().scrollTop;
    const save = () => useLibraryStore.getState().setScrollTop(main.scrollTop);
    main.addEventListener("scroll", save, { passive: true });
    return () => main.removeEventListener("scroll", save);
  }, []);

  return (
    <div ref={rootRef} className="page flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold tracking-tight mr-auto">Library</h1>
        {scan.scanning && (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">Scanning… {scan.count}</span>
        )}
        {admin && (
          <>
            <Link
              href="/ingest"
              className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11 gap-1.5")}
              title="Import rips"
            >
              <Import className="size-4" />
              Import
            </Link>
            <Link
              href="/library-maintenance"
              className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11 gap-1.5")}
              aria-label={`Maintenance, ${issues} data quality issues`}
              title="Maintenance"
            >
              <TriangleAlert className="size-4" />
              {issues > 0 && <span className="font-mono text-xs tabular-nums text-muted-foreground">{issues}</span>}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="pointer-coarse:size-11"
              onClick={() => libraryApi.startScan().then(setScan, reportError("Could not start a scan"))}
              disabled={scan.scanning}
              aria-label="Rescan library"
              title="Rescan library"
            >
              <RefreshCw className={cn("size-4", scan.scanning && "animate-spin")} />
            </Button>
          </>
        )}
      </div>

      <LibrarySearch>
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
      </LibrarySearch>
    </div>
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
