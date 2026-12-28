import { useCallback } from "react";
import { useLoaded } from "@/hooks/use-loaded";
import type { Connection, Release } from "@/lib/about/connections";
import { readJson } from "@/lib/read-json";

export type Located = Connection & { folder?: string };

export function useConnections(artist: string) {
  const load = useCallback(
    () =>
      fetch(`/api/library/about/connections?${new URLSearchParams({ artist })}`).then((r) =>
        readJson<{ connections: Located[]; missing: Release[] }>(r),
      ),
    [artist],
  );
  return useLoaded(load).data;
}
