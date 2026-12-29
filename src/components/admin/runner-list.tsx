"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { reportError } from "@/lib/report-error";
import type { RunnerStatus } from "@/lib/runners/runners";
import { runnersApi } from "@/lib/runners-api";
import { relativeTime } from "@/lib/time";

const POLL_MS = 2000;
/** When nothing runs: something may start by itself, and a failed answer is asked for again. */
const IDLE_POLL_MS = 15_000;
const SECOND_TAP_MS = 500;
const PERCENT = 100;

/** How the last run went, whichever runner it was. */
function outcome({ at, error, result }: RunnerStatus): string {
  if (at === null) return "Never run";
  const when = relativeTime(new Date(at).toISOString());
  if (error) return `${error} · ${when}`;
  const { failed = 0, firstError } = (result ?? {}) as { failed?: number | { error: string }[]; firstError?: string };
  const [failures, why] = Array.isArray(failed) ? [failed.length, failed[0]?.error] : [failed, firstError];
  return failures ? `Done ${when}. ${failures} failed, to be tried again next run: ${why}` : `Done ${when}`;
}

export function RunnerList() {
  const [runners, setRunners] = useState<RunnerStatus[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const busy = runners?.some((r) => r.running) ?? false;

  useEffect(() => {
    let current = true;
    const load = () =>
      runnersApi.list().then(
        (r) => {
          if (!current) return;
          setRunners(r);
          setFailure(null);
        },
        (e: Error) => current && setFailure(e.message),
      );
    load();
    const id = setInterval(load, busy ? POLL_MS : IDLE_POLL_MS);
    return () => {
      current = false;
      clearInterval(id);
    };
  }, [busy]);

  const press = async ({ id, name, running }: RunnerStatus) => {
    // Run turns into Stop, which a second tap would press
    setPressed(id);
    await (running ? runnersApi.stop(id) : runnersApi.start(id)).then(setRunners, reportError(`Could not ${running ? "stop" : "start"} ${name}`));
    await new Promise((r) => setTimeout(r, SECOND_TAP_MS));
    setPressed(null);
  };

  if (!runners && !failure) return <Skeleton className="h-64 rounded-lg" />;
  return (
    <>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <ul className="divide-y border-y">
        {runners?.map((r) => (
          <li key={r.id} className="flex items-center gap-4 py-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="font-medium">{r.name}</h2>
              <p className="text-sm text-muted-foreground">{r.about}</p>
              {r.running ? (
                <>
                  <p className="font-mono text-xs tabular-nums">
                    {r.total ? `${r.done.toLocaleString()} of ${r.total.toLocaleString()}` : r.done ? `${r.done.toLocaleString()} so far` : "Starting"}
                  </p>
                  {r.total > 0 && <Progress value={(r.done / r.total) * PERCENT} aria-label={r.name} />}
                </>
              ) : (
                <p className="font-mono text-xs text-muted-foreground">{outcome(r)}</p>
              )}
            </div>
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={pressed === r.id || r.stopping} onClick={() => press(r)} aria-label={`${r.running ? "Stop" : "Run"} ${r.name}`}>
              {r.stopping ? "Stopping" : r.running ? "Stop" : "Run now"}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
