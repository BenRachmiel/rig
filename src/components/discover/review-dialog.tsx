"use client";

import { musicBrainzArtistUrl } from "@/lib/links";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MatchPanel } from "@/components/discover/match-panel";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { discoverApi } from "@/lib/discover-api";
import type { DismissedItem } from "@/lib/discover/overview";

interface Props {
  /** Library artists with no ListenBrainz match. */
  unmatched: string[];
  /** Hand-set matches: library artist folder -> MusicBrainz ID. */
  overrides: Record<string, string>;
  /** Called after an artist is restored, so the recommendations can be reloaded. */
  onRestored: () => void;
  /** Called after a match is set or removed; the similar artists then need fetching. */
  onMatchChanged: () => void;
}

/** What has been set aside: artists you said no to (restorable) and library artists that could not be matched. */
export function ReviewDialog({ unmatched, overrides, onRestored, onMatchChanged }: Props) {
  const [dismissed, setDismissed] = useState<DismissedItem[] | null>(null);
  const [matching, setMatching] = useState<string | null>(null);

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

  const matched = () => {
    setMatching(null);
    onMatchChanged();
  };

  const unmatch = async (artist: string) => {
    try {
      await discoverApi.removeOverride(artist);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove the match");
      return;
    }
    toast.success(`Removed the hand-set match for ${artist}`);
    onMatchChanged();
  };

  return (
    <Dialog onOpenChange={load}>
      <DialogTrigger render={<Button variant="secondary" size="sm" />}>Review</DialogTrigger>
      <DialogContent className="max-h-[85vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-lg">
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
            No ListenBrainz match, so these artists do not feed recommendations. Match one by hand to bring it in;
            folders with no audio cannot be matched.
          </p>
          <ul className="flex flex-col gap-1.5">
            {unmatched.map((name) => (
              <li key={name} className="rounded-md border px-2.5 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm min-w-0 flex-1 truncate">{name}</span>
                  <Button size="sm" variant="outline" onClick={() => setMatching(matching === name ? null : name)}>
                    {matching === name ? "Cancel" : "Match"}
                  </Button>
                </div>
                {matching === name && <MatchPanel artist={name} onMatched={matched} />}
              </li>
            ))}
          </ul>
        </section>

        {Object.keys(overrides).length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Matched by hand ({Object.keys(overrides).length})</h3>
            <ul className="flex flex-col gap-1.5">
              {Object.entries(overrides).map(([artist, mbid]) => (
                <li key={artist} className="rounded-md border px-2.5 py-1.5 flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm truncate">{artist}</div>
                    <a
                      href={musicBrainzArtistUrl(mbid)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline"
                    >
                      MusicBrainz
                    </a>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => unmatch(artist)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
