"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useLoaded } from "@/hooks/use-loaded";
import type { Credit } from "@/lib/about/credits";
import { libraryHref } from "@/lib/album-path";
import { readJson } from "@/lib/read-json";

const FOLD_PEOPLE = 8;
export const MB_ARTIST = "https://musicbrainz.org/artist/";

type Located = Credit & { folder?: string };

export function Credits({ artist, album }: { artist: string; album: string }) {
  const load = useCallback(
    () => fetch(`/api/library/about/credits?${new URLSearchParams({ artist, album })}`).then((r) => readJson<{ credits: Located[] }>(r)),
    [artist, album],
  );
  const credits = useLoaded(load).data?.credits;
  const [all, setAll] = useState(false);
  if (!credits?.length) return null;

  return (
    <section className="flex flex-col gap-2" aria-label="Credits">
      <h2 className="text-lg font-semibold">Credits</h2>
      <ul className="border-t">
        {(all ? credits : credits.slice(0, FOLD_PEOPLE)).map((c) => (
          <li key={c.mbid} className="flex items-baseline justify-between gap-3 border-b py-2 text-sm">
            {c.folder ? (
              <Link href={libraryHref(c.folder)} className="shrink-0 underline underline-offset-4">{c.name}</Link>
            ) : (
              <a href={MB_ARTIST + c.mbid} target="_blank" rel="noreferrer" className="shrink-0 hover:underline">{c.name}</a>
            )}
            <span className="min-w-0 text-right text-xs text-muted-foreground">{c.roles.join(", ")}</span>
          </li>
        ))}
      </ul>
      {credits.length > FOLD_PEOPLE && (
        <Button variant="outline" size="sm" className="self-start rounded-full pointer-coarse:min-h-11" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${credits.length}`}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">From MusicBrainz</p>
    </section>
  );
}
