"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseMbid } from "@/components/discover/helpers";
import { discoverApi } from "@/lib/discover-api";
import type { ArtistCandidate } from "@/lib/discover/artist-search";

const mbUrl = (mbid: string) => `https://musicbrainz.org/artist/${mbid}`;

/** Pick the MusicBrainz artist a library folder really is: search by name, or paste an ID or URL. */
export function MatchPanel({ artist, onMatched }: { artist: string; onMatched: () => void }) {
  const [candidates, setCandidates] = useState<ArtistCandidate[] | null>(null);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    discoverApi
      .searchArtists(artist)
      .then(setCandidates)
      .catch((e) => {
        setCandidates([]);
        toast.error(e instanceof Error ? e.message : "Search failed");
      });
  }, [artist]);

  const choose = async (mbid: string) => {
    setBusy(true);
    try {
      await discoverApi.setOverride(artist, mbid);
      toast.success(`Matched ${artist}`);
      onMatched();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the match");
    } finally {
      setBusy(false);
    }
  };

  const pastedId = parseMbid(pasted);

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-md bg-muted/40 p-2">
      {!candidates ? (
        <p className="text-xs text-muted-foreground">Searching MusicBrainz…</p>
      ) : candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">No artist found by that name. Paste the ID below instead.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {candidates.map((c) => (
            <li key={c.mbid} className="flex items-center gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="truncate">
                  <span className="font-medium">{c.name}</span>
                  {c.disambiguation && <span className="text-muted-foreground"> · {c.disambiguation}</span>}
                </div>
                <div className="text-muted-foreground truncate">
                  {[c.type, c.country, c.begin && `since ${c.begin}`].filter(Boolean).join(" · ")}{" "}
                  <a href={mbUrl(c.mbid)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    MusicBrainz
                  </a>
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => choose(c.mbid)}>
                Use
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder="Or paste a MusicBrainz artist ID or URL"
          aria-label={`MusicBrainz ID for ${artist}`}
        />
        <Button size="sm" disabled={!pastedId || busy} onClick={() => pastedId && choose(pastedId)}>
          Set
        </Button>
      </div>
    </div>
  );
}
