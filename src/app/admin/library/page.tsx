"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { IssuePanel } from "@/components/library/issue-panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useScan } from "@/hooks/use-scan";
import { cn } from "@/lib/utils";
import { preampApi } from "@/lib/preamp-api";
import { reportError } from "@/lib/report-error";
import * as libraryApi from "@/lib/library-api";
import type { Stats, LibraryEntry } from "@/types/api";

/** What is wrong with the files, and the scan that reads them. */
export default function AdminLibraryPage() {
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

  const [scans, setScans] = useState(0);
  const { scan, start } = useScan(() => {
    refreshStats();
    setScans(scans + 1);
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase text-muted-foreground">
          {scan.scanning
            ? `Scanning… ${scan.count}`
            : stats && `${stats.artists} artists · ${stats.albums} albums · ${stats.songs} songs`}
        </p>
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={start} disabled={scan.scanning}>
          <RefreshCw className={cn("mr-1.5 size-3.5", scan.scanning && "animate-spin")} />
          Rescan
        </Button>
      </div>
      {stats ? (
        <IssuePanel stats={stats} artists={artists} onStatsRefresh={refreshStats} scans={scans} />
      ) : (
        <Skeleton className="h-32 rounded-lg" />
      )}
    </div>
  );
}
