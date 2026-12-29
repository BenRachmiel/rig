"use client";

import Link from "next/link";
import { Import } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useIsAdmin } from "@/hooks/use-me";
import { useScan } from "@/hooks/use-scan";
import { cn } from "@/lib/utils";
import { useLibraryStore } from "@/stores/library-store";

export function LibraryHeader() {
  const admin = useIsAdmin();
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
      {admin && (
        <Link
          href="/ingest"
          className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11 gap-1.5")}
          title="Import rips"
        >
          <Import className="size-4" />
          Import
        </Link>
      )}
    </div>
  );
}
