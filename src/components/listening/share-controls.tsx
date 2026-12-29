"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatListenTime } from "@/lib/listening-format";
import { reportError } from "@/lib/report-error";
import { embedSnippet, pageUrl, shareApi } from "@/lib/share-api";
import {
  MAX_PUBLIC_NAME,
  PUBLIC_LISTS,
  PUBLIC_RANGES,
  type PublicRangeKey,
  type SharePage,
  type Snapshot,
} from "@/types/public-stats";

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`), reportError("Could not copy"));

/** Everything the public page will hold, range by range. */
function Preview({ snapshot }: { snapshot: Snapshot }) {
  const [range, setRange] = useState<PublicRangeKey>("30d");
  const shown = snapshot[range];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Tabs value={range} onValueChange={(v) => setRange(v as PublicRangeKey)}>
        <TabsList>
          {PUBLIC_RANGES.map((r) => (
            <TabsTrigger key={r.value} value={r.value}>{r.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="max-h-[35dvh] overflow-y-auto rounded-lg border p-3">
        <p className="font-medium">
          {shown.plays.toLocaleString()} plays · {formatListenTime(shown.seconds)}
        </p>
        {PUBLIC_LISTS.map(({ key, title }) => {
          const rows: { name: string; artist?: string; plays: number }[] = shown[key];
          return (
            rows.length > 0 && (
              <section key={key} className="mt-3">
                <h3 className="text-xs text-muted-foreground">{title}</h3>
                <ol>
                  {rows.map((row, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">
                        {row.name}
                        {row.artist !== undefined && <span className="text-muted-foreground"> · {row.artist}</span>}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{row.plays}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )
          );
        })}
      </div>
    </div>
  );
}

/** Mounted while open, so that each opening previews the stats afresh. */
function PublicizeDialog({ onClose, onPublished }: { onClose: () => void; onPublished: (page: SharePage) => void }) {
  const [name, setName] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    shareApi.preview().then((p) => setSnapshot(p.snapshot), reportError("Could not preview"));
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    shareApi.publish(name).then(
      ({ page }) => {
        onPublished(page);
        onClose();
      },
      (error) => {
        setBusy(false);
        reportError("Could not publicize")(error);
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] grid-cols-1 overflow-y-auto">
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Publicize your listening</DialogTitle>
            <DialogDescription>
              Anyone with the link will see the name, the date and what is below, without signing in. It stays as it is
              now until you refresh it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="public-name">Publicize as…</Label>
            <Input id="public-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_PUBLIC_NAME} autoComplete="off" />
          </div>
          {snapshot ? <Preview snapshot={snapshot} /> : <Skeleton className="h-40" />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !snapshot || busy}>
              Publicize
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
  const [publicizing, setPublicizing] = useState(false);
  const [turningOff, setTurningOff] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    shareApi.mine().then((r) => setPage(r.page), reportError("Could not check your public page"));
  }, []);

  if (page === undefined) return null;

  const refresh = () => {
    setRefreshing(true);
    shareApi
      .refresh()
      .then((r) => {
        setPage(r.page);
        toast.success("Public page updated");
      }, reportError("Could not refresh"))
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
          <Button variant="ghost" size="sm" onClick={() => setTurningOff(true)}>Turn off</Button>
        </>
      ) : (
        <>
          <p className="mr-auto text-sm text-muted-foreground">Your listening stats are private</p>
          <Button variant="secondary" size="sm" onClick={() => setPublicizing(true)}>Publicize…</Button>
        </>
      )}
      {publicizing && <PublicizeDialog onClose={() => setPublicizing(false)} onPublished={setPage} />}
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
