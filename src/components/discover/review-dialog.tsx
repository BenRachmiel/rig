"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { discoverApi } from "@/lib/discover-api";
import type { DismissedItem } from "@/lib/discover/overview";

interface Props {
  /** Library artists with no ListenBrainz match. */
  unmatched: string[];
  /** Called after an artist is restored, so the recommendations can be reloaded. */
  onRestored: () => void;
}

/** What has been set aside: artists you said no to (restorable) and library artists that could not be matched. */
export function ReviewDialog({ unmatched, onRestored }: Props) {
  const [dismissed, setDismissed] = useState<DismissedItem[] | null>(null);

  const load = (open: boolean) => {
    if (!open) return;
    discoverApi
      .dismissed()
      .then(setDismissed)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load dismissed artists"));
  };

  const restore = async (item: DismissedItem) => {
    try {
      await discoverApi.undismiss(item.mbid);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not restore");
      return;
    }
    setDismissed((list) => list && list.filter((d) => d.mbid !== item.mbid));
    toast.success(`Restored ${item.name}`);
    onRestored();
  };

  return (
    <Dialog onOpenChange={load}>
      <DialogTrigger render={<Button variant="secondary" size="sm" />}>Review</DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Set aside</DialogTitle>
        </DialogHeader>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Dismissed{dismissed ? ` (${dismissed.length})` : ""}</h3>
          {!dismissed ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : dismissed.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nothing dismissed. The X on a recommendation sets it aside here.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {dismissed.map((d) => (
                <li key={d.mbid} className="rounded-md border px-2.5 py-1.5 flex items-center gap-2">
                  <span className="text-sm min-w-0 flex-1 truncate">{d.name}</span>
                  <Button size="sm" variant="outline" onClick={() => restore(d)}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Not matched ({unmatched.length})</h3>
          <p className="text-xs text-muted-foreground">
            No ListenBrainz match, so these artists do not feed recommendations. Obscure names, and folders with no
            audio, end up here.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {unmatched.map((name) => (
              <span key={name} className="rounded-full border px-2 py-0.5 text-xs">
                {name}
              </span>
            ))}
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
