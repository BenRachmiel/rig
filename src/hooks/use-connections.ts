import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { useLoaded } from "@/hooks/use-loaded";
import type { Release } from "@/lib/about/connections";
import { readJson } from "@/lib/read-json";

/** Another artist, with their folder when the library has them. */
export type Located = { mbid: string; name: string; why?: string; folder?: string };

export function useSimilar(artist: string) {
  const load = useCallback(
    () => fetch(`/api/library/about/similar?${new URLSearchParams({ artist })}`).then((r) => readJson<{ similar: Located[] }>(r)),
    [artist],
  );
  const { data, error } = useLoaded(load);
  // An extra: the page stands without it
  useEffect(() => {
    if (error) console.warn("no similar artists", error);
  }, [error]);
  return data?.similar;
}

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
