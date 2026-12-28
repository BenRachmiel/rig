"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ClusterDialog } from "@/components/discover/cluster-dialog";
import { becauseText, latestOnly } from "@/components/discover/helpers";
import { RecommendationList } from "@/components/discover/recommendation-list";
import { ReviewDialog } from "@/components/discover/review-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { discoverApi, type Clusters, type RefreshState } from "@/lib/discover-api";
import type { Recommendation, Recommendations } from "@/lib/discover/recommend";
import { cn } from "@/lib/utils";

const WHOLE_LIBRARY = "__library__";
const POLL_MS = 2000;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Request failed");
const fail = (e: unknown) => toast.error(messageOf(e));

/** Saved artist photos, and how the last run went. */
function photosText({ photos, photosHeld }: RefreshState): string {
  const held = `${photosHeld} artist photos`;
  if (photos.running) return `${held}, fetching more`;
  if (photos.error) return `${held} (stopped: ${photos.error})`;
  const failed = photos.result?.failed ?? [];
  return failed.length ? `${held} (${failed.length} failed: ${failed[0].error})` : held;
}

export default function DiscoverPage() {
  const [state, setState] = useState<RefreshState | null>(null);
  const [clusters, setClusters] = useState<Clusters>({});
  const [library, setLibrary] = useState<string[]>([]);
  const [cluster, setCluster] = useState(WHOLE_LIBRARY);
  const [recs, setRecs] = useState<Recommendations | null>(null);
  const [recsError, setRecsError] = useState<string | null>(null);
  const wasRunning = useRef(false);
  // For callbacks that outlive a render, such as a toast's Undo.
  const selected = useRef(WHOLE_LIBRARY);
  const admin = useIsAdmin();

  const fetchRecs = useMemo(
    () =>
      latestOnly(
        discoverApi.recommendations,
        (r) => {
          setRecs(r);
          setRecsError(null);
        },
        (e) => {
          setRecsError(messageOf(e));
          fail(e);
        },
      ),
    [],
  );
  const loadRecs = useCallback(
    (name: string) => fetchRecs(name === WHOLE_LIBRARY ? null : name),
    [fetchRecs],
  );

  const loadClusters = useCallback(
    () =>
      discoverApi
        .clusters()
        .then((r) => {
          setClusters(r.clusters);
          setLibrary(r.library);
        })
        .catch(fail),
    [],
  );

  useEffect(() => {
    discoverApi.refreshState().then(setState).catch(fail);
    loadClusters();
    loadRecs(WHOLE_LIBRARY);
  }, [loadClusters, loadRecs]);

  const running = state?.running ?? false;
  const polling = running || (state?.photos.running ?? false);
  useEffect(() => {
    if (!polling) return;
    const id = setInterval(() => discoverApi.refreshState().then(setState).catch(fail), POLL_MS);
    return () => clearInterval(id);
  }, [polling]);

  useEffect(() => {
    if (wasRunning.current && state && !state.running) {
      if (state.error) toast.error(`Refresh failed: ${state.error}`);
      else {
        const failed = state.result?.failed ?? [];
        const done = `Refresh complete: ${state.result?.fetched ?? 0} lists updated`;
        if (!failed.length) toast.success(done);
        else toast.warning(`${done}. Failed: ${becauseText(failed.map((f) => `${f.artist} (${f.error})`))}`);
      }
      loadClusters();
      loadRecs(cluster);
    }
    wasRunning.current = running;
  }, [running, state, cluster, loadClusters, loadRecs]);

  const refresh = async () => {
    try {
      if (!(await discoverApi.startRefresh())) toast.info("A refresh is already running");
      setState(await discoverApi.refreshState());
    } catch (e) {
      fail(e);
    }
  };

  const choose = (name: string | null) => {
    if (!name) return;
    setCluster(name);
    selected.current = name;
    loadRecs(name);
  };

  const dismiss = async (item: Recommendation) => {
    try {
      await discoverApi.dismiss(item.mbid);
    } catch (e) {
      fail(e);
      return;
    }
    setRecs((r) => r && { ...r, items: r.items.filter((i) => i.mbid !== item.mbid) });
    toast(`Dismissed ${item.name}`, {
      action: {
        label: "Undo",
        onClick: () =>
          discoverApi
            .undismiss(item.mbid)
            .then(() => loadRecs(selected.current))
            .catch(fail),
      },
    });
  };

  const clustersSaved = (saved: Clusters) => {
    setClusters(saved);
    if (cluster !== WHOLE_LIBRARY && !(cluster in saved)) choose(WHOLE_LIBRARY);
  };

  // The select shows a value's label only when given this mapping; otherwise it shows the raw value.
  const clusterLabels = { [WHOLE_LIBRARY]: "Whole library", ...Object.fromEntries(Object.keys(clusters).map((n) => [n, n])) };

  return (
    <div className="max-w-3xl mx-auto px-4 py-4 md:px-6 md:py-6 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Discover</h1>
          {state && (
            <p className="text-xs text-muted-foreground">
              {state.resolved}/{state.library} artists matched · {state.listsFetched} similarity lists · {photosText(state)}
            </p>
          )}
        </div>
        {admin && (
          <Button variant="secondary" size="sm" onClick={refresh} disabled={running}>
            <RefreshCw className={cn("size-3.5", running && "animate-spin")} />
            {running ? "Refreshing" : "Refresh"}
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Select value={cluster} onValueChange={choose} items={clusterLabels}>
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={WHOLE_LIBRARY}>Whole library</SelectItem>
            {Object.keys(clusters).map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {admin && (
          <>
            <ClusterDialog library={library} clusters={clusters} onSaved={clustersSaved} />
            <ReviewDialog
              unmatched={state?.unmatched ?? []}
              overrides={state?.overrides ?? {}}
              onRestored={() => loadRecs(cluster)}
              onMatchChanged={refresh}
            />
          </>
        )}
      </div>

      {!recs && recsError ? (
        <p role="alert" className="text-sm text-destructive">{recsError}</p>
      ) : !recs ? (
        <Skeleton className="h-48 rounded-lg" />
      ) : state && state.library === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing indexed yet. Refresh to read your library and fetch similar artists from ListenBrainz.
        </p>
      ) : recs.seeds === 0 ? (
        <p className="text-sm text-muted-foreground">
          No similarity data for this selection yet. Refresh, or pick a cluster of artists ListenBrainz knows.
        </p>
      ) : (
        <>
          <RecommendationList items={recs.items} onDismiss={admin ? dismiss : undefined} />
          {recs.skipped.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {recs.skipped.length} of these artists have no ListenBrainz match and were left out.
            </p>
          )}
        </>
      )}
    </div>
  );
}
