"use client";

import { useScan } from "@/hooks/use-scan";
import { useLibraryStore } from "@/stores/library-store";

export function LibraryHeader() {
  const { scan } = useScan(() => {
    const { view, refresh } = useLibraryStore.getState();
    if (view !== "artists" && view !== "playlists") refresh(view);
  });

  return (
    <div className="flex items-center gap-2">
      <h1 className="text-xl font-semibold tracking-tight mr-auto">Library</h1>
      {scan.scanning && (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">Scanning… {scan.count}</span>
      )}
    </div>
  );
}
