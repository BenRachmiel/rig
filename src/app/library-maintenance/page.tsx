"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IssuePanel } from "@/components/library/issue-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { preampApi } from "@/lib/preamp-api";
import { reportError } from "@/lib/report-error";
import * as libraryApi from "@/lib/library-api";
import type { Stats, LibraryEntry } from "@/types/api";

export default function MaintenancePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [artists, setArtists] = useState<LibraryEntry[]>([]);

  const refreshStats = useCallback(() => {
    preampApi.stats().then(setStats, reportError("Could not load library stats"));
  }, []);

  useEffect(() => {
    refreshStats();
    libraryApi.browse("").then(
      (r) => setArtists(r.entries.filter((e) => e.type === "directory")),
      reportError("Could not load artists"),
    );
  }, [refreshStats]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-4 md:px-6 md:py-6 flex flex-col gap-4">
      <nav className="flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/library" className="hover:text-foreground transition-colors">Library</Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-foreground">Maintenance</span>
      </nav>

      {stats ? (
        <>
          <p className="text-sm text-muted-foreground">
            {stats.artists} artists · {stats.albums} albums · {stats.songs} songs
          </p>
          <IssuePanel stats={stats} artists={artists} onStatsRefresh={refreshStats} />
        </>
      ) : (
        <Skeleton className="h-32 rounded-lg" />
      )}
    </div>
  );
}
