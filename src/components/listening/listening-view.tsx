"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { listeningApi } from "@/lib/listening-api";
import type { ListeningRange, ListeningStats } from "@/lib/listening";
import { demoListening } from "@/lib/listening-demo";
import { ListeningDashboard } from "./listening-dashboard";
import { RangeTabs } from "./range-tabs";
import { ShareControls } from "./share-controls";

/** `/stats?demo` renders sample data, handy for designing before any plays exist. */
export function ListeningView({ user = "" }: { user?: string }) {
  const demo = useSearchParams().has("demo");
  const [range, setRange] = useState<ListeningRange>("30d");
  const [loaded, setLoaded] = useState<{ key: string; stats?: ListeningStats; error?: string } | null>(null);
  const key = `${demo}:${range}:${user}`;

  useEffect(() => {
    let current = true;
    const load = demo ? Promise.resolve(demoListening(range)) : listeningApi.get(range, undefined, undefined, user || undefined);
    load
      .then((stats) => current && setLoaded({ key, stats }))
      .catch((e: Error) => current && setLoaded({ key, error: e.message }));
    return () => {
      current = false;
    };
  }, [demo, range, user, key]);

  const result = loaded?.key === key ? loaded : null;

  return (
    <div>
      {!user && !demo && <ShareControls />}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {user === "all" ? "What everybody has been playing" : user ? "What they have been playing" : "What you have been playing"}
          {demo && " (sample data)"}
        </p>
        <RangeTabs value={range} onChange={setRange} />
      </div>

      {result?.error ? (
        <p className="text-sm text-destructive">Could not load listening stats: {result.error}</p>
      ) : result?.stats ? (
        <ListeningDashboard stats={result.stats} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-64 sm:col-span-2" />
        </div>
      )}
    </div>
  );
}
