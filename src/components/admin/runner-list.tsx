"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { reportError } from "@/lib/report-error";
import type { RunnerStatus } from "@/lib/runners/runners";
import { runnersApi } from "@/lib/runners-api";
import { relativeTime } from "@/lib/time";
import { RUN_MODES, type RunMode } from "@/types/api";

const POLL_MS = 2000;
/** When nothing runs: something may start by itself, and a failed answer is asked for again. */
const IDLE_POLL_MS = 15_000;
const SECOND_TAP_MS = 500;
const PERCENT = 100;

const MODES: Record<RunMode, { label: string; about: string }> = {
  update: { label: "Update", about: "Looks up what is missing or out of date." },
  gaps: { label: "Fill gaps", about: "Looks up only what is missing, earlier misses included." },
  all: { label: "Refresh all", about: "Asks for everything again, which takes hours on a big library." },
};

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
  const [mode, setMode] = useState<RunMode>("update");
  /** Waiting for a yes to refreshing everything. */
  const [asking, setAsking] = useState<RunnerStatus | null>(null);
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
    await (running ? runnersApi.stop(id) : runnersApi.start(id, mode)).then(setRunners, reportError(`Could not ${running ? "stop" : "start"} ${name}`));
    await new Promise((r) => setTimeout(r, SECOND_TAP_MS));
    setPressed(null);
  };

  if (!runners && !failure) return <Skeleton className="h-64 rounded-lg" />;
  return (
    <>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How much to redo">
        {RUN_MODES.map((m) => (
          <Button key={m} variant={m === mode ? "secondary" : "ghost"} size="sm" className="rounded-full pointer-coarse:min-h-11" aria-pressed={m === mode} onClick={() => setMode(m)}>
            {MODES[m].label}
          </Button>
        ))}
        <p className="text-sm text-muted-foreground">{MODES[mode].about}</p>
      </div>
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
            <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" disabled={pressed === r.id || r.stopping} onClick={() => (mode === "all" && !r.running ? setAsking(r) : press(r))} aria-label={`${r.running ? "Stop" : "Run"} ${r.name}`}>
              {r.stopping ? "Stopping" : r.running ? "Stop" : "Run now"}
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={`Refresh all: ${asking?.name}`}
        description="Everything it looks up is asked for again. On a big library this takes hours."
        confirmLabel="Refresh all"
        variant="default"
        onConfirm={() => asking && press(asking)}
      />
    </>
  );
}
