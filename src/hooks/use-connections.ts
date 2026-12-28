import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { useLoaded } from "@/hooks/use-loaded";
import type { Connection, Release } from "@/lib/about/connections";
import { readJson } from "@/lib/read-json";

export type Located = Connection & { folder?: string };

/** `renewed` counts the times the page was asked to update. */
export function useConnections(artist: string, renewed: number) {
  const load = useCallback(
    () => {
      const params = new URLSearchParams({ artist, ...(renewed && { refresh: String(renewed) }) });
      return fetch(`/api/library/about/connections?${params}`).then((r) => readJson<{ connections: Located[]; missing: Release[] }>(r));
    },
    [artist, renewed],
  );
  const { data, error } = useLoaded(load);
  useEffect(() => {
    if (error && renewed) toast.error("Could not update connections");
  }, [error, renewed]);
  return data;
}
