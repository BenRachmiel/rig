"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import { AlbumFinder } from "@/components/ingest/album-finder";
import { AlbumReview } from "@/components/ingest/album-review";
import { ChatPanel } from "@/components/ingest/chat-panel";
import { InboxFiles } from "@/components/ingest/inbox-files";
import { SplitHandle } from "@/components/ingest/split-handle";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ingestApi } from "@/lib/ingest-api";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import type { IngestView } from "@/lib/ingest/types";

/** Often enough for the model's words to flow. */
const BUSY_POLL_MS = 700;

export default function IngestPage() {
  const [view, setView] = useState<IngestView | null>(null);
  /** Waiting for the owner to confirm. */
  const [doomed, setDoomed] = useState<string | null>(null);
  const chatShare = useSettingsStore((s) => s.importChatShare);
  const setSetting = useSettingsStore((s) => s.set);

  const act = useCallback(
    (what: string, call: Promise<IngestView>) => call.then(setView, reportError(what)),
    [],
  );

  useEffect(() => {
    act("Could not load the import", ingestApi.view());
  }, [act]);

  const phase = view?.phase ?? "idle";
  useEffect(() => {
    if (phase === "idle") return;
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    // One after another, so a slow answer never overtakes a newer one
    const poll = async () => {
      const next = await ingestApi.view().catch(reportError("Could not load the import"));
      if (!current) return;
      if (next) setView(next);
      timer = setTimeout(poll, BUSY_POLL_MS);
    };
    timer = setTimeout(poll, BUSY_POLL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [phase]);

  if (!view) return <Skeleton className="m-6 h-48 rounded-lg" />;

  const busy = phase !== "idle";
  const ready = view.albums.filter((a) => a.status !== "imported" && !a.problems.length);
  const pick = (id: string) => (edition: string) => act("Could not use this edition", ingestApi.pick(id, edition));
  const scan = (manual: boolean) => act("Could not scan", ingestApi.scan(manual));
  const fromFiles = (id: string) => () => act("Could not use the files’ tags", ingestApi.fromFiles(id));
  const approve = (ids: string[]) => act("Could not import", ingestApi.import(view.revision, ids));

  return (
    <div className="flex flex-col gap-4 px-4 py-4 md:px-6 md:py-6 lg:h-full">
      <div className="flex flex-wrap items-center gap-2">
        <nav className="mr-auto flex items-center gap-1 text-sm text-muted-foreground">
          <Link href="/library" className="transition-colors hover:text-foreground">Library</Link>
          <ChevronRight className="h-3 w-3" />
          <h1 className="text-foreground">Import rips</h1>
        </nav>
        {view.configured && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => scan(true)}>
            Scan without the model
          </Button>
        )}
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => scan(!view.configured)}>
          <RefreshCw className={cn(phase === "scanning" && "animate-spin")} />
          {view.scanned ? "Scan again" : "Scan the inbox"}
        </Button>
        {ready.length > 1 && (
          <Button size="sm" disabled={busy} onClick={() => approve(ready.map((a) => a.id))}>
            Approve all {ready.length}
          </Button>
        )}
      </div>

      {!view.configured && (
        <p className="text-sm text-muted-foreground">
          No model is set up, so you choose each album yourself. LLM_URL and LLM_MODEL let a model plan the import.
        </p>
      )}
      {!view.configured && busy && (
        <p role="status" className="text-sm text-muted-foreground">{view.detail || "Working"}…</p>
      )}
      {view.error && <p role="alert" className="text-sm text-destructive">{view.error}</p>}

      <div
        style={{ "--chat": `${chatShare}%` } as CSSProperties}
        className={cn(
          "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-rows-[minmax(0,1fr)] lg:gap-0",
          view.configured && "lg:grid-cols-[minmax(0,1fr)_1rem_var(--chat)]",
        )}
      >
        <div className="order-2 flex min-h-0 flex-col gap-4 lg:order-1 lg:overflow-y-auto">
          {view.albums.map((album) => (
            <AlbumReview
              key={album.id}
              album={album}
              disabled={busy}
              onEdit={(edits) => act("Could not change it", ingestApi.edit(album.id, edits))}
              onPick={pick(album.id)}
              onUseFiles={fromFiles(album.id)}
              onUpload={(image) => act("Could not use this picture", ingestApi.uploadCover(album.id, image))}
              onImport={() => approve([album.id])}
            />
          ))}
          {view.scanned && !busy && view.albums.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">Nothing is staged.</p>
          )}
          {view.left.length > 0 && (
            <section className="rounded-xl border p-4">
              <h2 className="text-sm font-medium">Staying in the inbox</h2>
              <ul className="mt-2 flex flex-col gap-3 text-sm">
                {view.left.map(({ id, path, reason }) => (
                  <li key={path} className="break-words">
                    {path}
                    <span className="mb-1.5 block text-xs text-muted-foreground">{reason}</span>
                    {id && (
                      <div className="flex flex-wrap items-start gap-2">
                        <AlbumFinder id={id} label="Find album" disabled={busy} onPick={pick(id)} />
                        <Button variant="outline" size="xs" disabled={busy} onClick={fromFiles(id)}>
                          Use the files’ tags
                        </Button>
                      </div>
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      className="mt-1 text-destructive"
                      disabled={busy}
                      onClick={() => setDoomed(path)}
                    >
                      <Trash2 /> Delete
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <InboxFiles revision={view.revision} disabled={busy} onDelete={setDoomed} />
        </div>
        {view.configured && (
          <>
            <SplitHandle
              share={chatShare}
              onChange={(share) => setSetting("importChatShare", share)}
              className="hidden lg:order-2 lg:flex"
            />
            <div className="order-1 h-[28rem] min-h-0 lg:order-3 lg:h-auto">
              <ChatPanel
                view={view}
                onSend={(message) => act("Could not send", ingestApi.send(message))}
                onStop={() => act("Could not stop", ingestApi.stop())}
              />
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={!!doomed}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete from the inbox?"
        description={`${doomed} will be gone for good. A folder goes with everything in it.`}
        confirmLabel="Delete"
        onConfirm={() => act("Could not delete", ingestApi.remove(doomed!))}
      />
    </div>
  );
}
