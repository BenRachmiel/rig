"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { localDay } from "@/lib/listening-format";
import { reportError } from "@/lib/report-error";
import { clock, embedSnippet, pageUrl, shareApi } from "@/lib/share-api";
import { MAX_PUBLIC_NAME, type SharePage, type Snapshot } from "@/types/public-stats";
import { PublicView } from "./public-view";

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`), reportError("Could not copy"));

/** Why something could not be fetched, and a way to ask again. */
function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2">
      <p className="min-w-0 flex-1 text-sm break-words text-destructive">{what}</p>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

interface PublicizeDialogProps {
  /** The page being changed; none when publicizing anew. */
  page?: SharePage;
  onClose: () => void;
  onPublished: (page: SharePage) => void;
  onFailed: () => void;
}

/** Mounted while open, so that each opening previews the stats afresh. */
function PublicizeDialog({ page, onClose, onPublished, onFailed }: PublicizeDialogProps) {
  const [name, setName] = useState(page?.name ?? "");
  const [showWhen, setShowWhen] = useState(page?.showWhen ?? false);
  const [preview, setPreview] = useState<{ showWhen: boolean; snapshot?: Snapshot; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  // Never the one made under the other choice
  const { snapshot, error } = (preview?.showWhen === showWhen && preview) || {};

  useEffect(() => {
    let current = true;
    shareApi.preview(showWhen).then(
      (p) => current && setPreview({ showWhen, snapshot: p.snapshot }),
      (e: Error) => current && setPreview({ showWhen, error: e.message }),
    );
    return () => {
      current = false;
    };
  }, [showWhen, attempt]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    shareApi.publish(name, showWhen, page?.token).then(
      (r) => {
        onPublished(r.page);
        onClose();
      },
      (failure) => {
        setBusy(false);
        reportError(page ? "Could not save" : "Could not publicize")(failure);
        onFailed();
      },
    );
  };
  const action = page ? (busy ? "Saving…" : "Save") : busy ? "Publishing…" : "Publicize";

  return (
    // Once sent it cannot be called back, so the dialog stays until there is an answer
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[90dvh] flex-col overflow-y-auto sm:max-w-5xl">
        <form onSubmit={submit} className="flex min-h-0 min-w-0 flex-col gap-3">
          <DialogHeader>
            <DialogTitle>{page ? "Edit your public page" : "Publicize your listening"}</DialogTitle>
            <DialogDescription>
              Anyone with the link will see what is below, without signing in. It stays like that until you refresh or edit it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="public-name">Publicize as…</Label>
            <Input id="public-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_PUBLIC_NAME} autoComplete="off" disabled={busy} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Label id="show-when-label" htmlFor="show-when">Show when I listen</Label>
              <p id="show-when-about" className="text-muted-foreground">
                {showWhen
                  ? "On: adds streaks, and charts of plays over time and time of day. Scroll the preview to see them."
                  : "Off: no streaks or charts of when you listen. Totals for recent ranges still show recent listening."}
              </p>
            </div>
            <Switch
              id="show-when"
              aria-labelledby="show-when-label"
              aria-describedby="show-when-about"
              checked={showWhen}
              onCheckedChange={setShowWhen}
              disabled={busy}
            />
          </div>
          {/* The one part that scrolls, so that the rest stays in reach */}
          <div className="min-h-20 min-w-0 flex-auto overflow-x-hidden overflow-y-auto rounded-lg border p-4 md:p-6">
            {snapshot ? (
              <PublicView name={name.trim() || "Your name"} nameAs="p" asOf={localDay(clock())} snapshot={snapshot} />
            ) : error ? (
              <Failed
                what={`Could not load the preview: ${error}`}
                onRetry={() => {
                  setPreview(null);
                  setAttempt((n) => n + 1);
                }}
              />
            ) : (
              <Skeleton className="h-40" />
            )}
          </div>
          <DialogFooter className="flex-row items-center justify-end">
            {busy && <p role="status" className="mr-auto text-muted-foreground">Publishing, this can take a moment</p>}
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !snapshot || busy}>
              {action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Turning your own stats public, and off again. */
export function ShareControls() {
  // undefined until known
  const [page, setPage] = useState<SharePage | null | undefined>(undefined);
  const [checkError, setCheckError] = useState<string>();
  // The page being edited, null for a new one, undefined while the dialog is closed
  const [editing, setEditing] = useState<SharePage | null | undefined>(undefined);
  const [turningOff, setTurningOff] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const check = useCallback(
    () =>
      shareApi.mine().then(
        (r) => {
          setPage(r.page);
          setCheckError(undefined);
        },
        (e: Error) => setCheckError(e.message),
      ),
    [],
  );
  useEffect(() => void check(), [check]);

  if (checkError !== undefined) {
    return (
      <div className="mb-4 border-y py-3">
        <Failed what={`Could not check your public page: ${checkError}`} onRetry={check} />
      </div>
    );
  }
  if (page === undefined) return null;

  const refresh = () => {
    setRefreshing(true);
    shareApi
      .refresh()
      .then((r) => {
        setPage(r.page);
        toast.success("Public page updated");
      }, (error) => {
        reportError("Could not refresh")(error);
        // It may be gone: removed by an admin, or turned off elsewhere
        return check();
      })
      .finally(() => setRefreshing(false));
  };
  const copyFor = (token: string, what: string, of: (url: string) => string) =>
    copy(of(pageUrl(window.location.origin, token)), what);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 border-y py-3">
      {page ? (
        <>
          <p className="mr-auto min-w-0 text-sm break-words">
            Public as{" "}
            <a href={`/s/${page.token}`} target="_blank" className="font-medium underline underline-offset-3">
              {page.name}
            </a>
            <span className="text-muted-foreground"> · as of {page.asOf}</span>
          </p>
          <Button variant="secondary" size="sm" onClick={() => copyFor(page.token, "Link", (url) => url)}>Copy link</Button>
          <Button variant="secondary" size="sm" onClick={() => copyFor(page.token, "Embed code", embedSnippet)}>Copy embed</Button>
          <Button variant="secondary" size="sm" onClick={refresh} disabled={refreshing}>Refresh</Button>
          <Button variant="secondary" size="sm" onClick={() => setEditing(page)}>Edit</Button>
          <Button variant="ghost" size="sm" onClick={() => setTurningOff(true)}>Turn off</Button>
        </>
      ) : (
        <>
          <p className="mr-auto text-sm text-muted-foreground">Your listening stats are private</p>
          <Button variant="secondary" size="sm" onClick={() => setEditing(null)}>Publicize…</Button>
        </>
      )}
      {editing !== undefined && (
        <PublicizeDialog page={editing ?? undefined} onClose={() => setEditing(undefined)} onPublished={setPage} onFailed={check} />
      )}
      <ConfirmDialog
        open={turningOff}
        onOpenChange={setTurningOff}
        title="Turn off your public page"
        description="The link and any embeds stop working. Publicizing again makes a new link."
        confirmLabel="Turn off"
        onConfirm={() => shareApi.turnOff().then(() => setPage(null), reportError("Could not turn off"))}
      />
    </div>
  );
}
