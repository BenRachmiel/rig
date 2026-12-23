"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { LISTENING_RANGES, listeningApi, type ListeningRange, type ListeningStats } from "@/lib/listening-api";
import { demoListening } from "@/lib/listening-demo";
import { ListeningDashboard } from "./listening-dashboard";

/** `/listening?demo` renders sample data, handy for designing before any plays exist. */
export function ListeningView() {
  const demo = useSearchParams().has("demo");
  const [range, setRange] = useState<ListeningRange>("30d");
  const [loaded, setLoaded] = useState<{ key: string; stats?: ListeningStats; error?: string } | null>(null);
  const key = `${demo}:${range}`;

  useEffect(() => {
    let current = true;
    const load = demo ? Promise.resolve(demoListening(range)) : listeningApi.get(range);
    load
      .then((stats) => current && setLoaded({ key, stats }))
      .catch((e: Error) => current && setLoaded({ key, error: e.message }));
    return () => {
      current = false;
    };
  }, [demo, range, key]);

  const result = loaded?.key === key ? loaded : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Listening</h1>
          <p className="text-sm text-muted-foreground">What you have been playing{demo && " (sample data)"}</p>
        </div>
        <Tabs value={range} onValueChange={(v) => setRange(v as ListeningRange)}>
          <TabsList>
            {LISTENING_RANGES.map((r) => (
              <TabsTrigger key={r.value} value={r.value}>{r.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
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
