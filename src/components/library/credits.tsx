"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { artistMenu, SongContextMenu } from "@/components/library/song-menu";
import { Button } from "@/components/ui/button";
import { useLoaded } from "@/hooks/use-loaded";
import type { Credit, Edition } from "@/lib/about/credits";
import { libraryHref } from "@/lib/album-path";
import { musicBrainzArtistUrl } from "@/lib/links";
import { readJson } from "@/lib/read-json";

const FOLD_PEOPLE = 8;

type Located = Credit & { folder?: string };

/** MusicBrainz's own codes and those of countries that are gone. XU is its code for unknown. */
const AREAS: Record<string, string> = {
  XW: "Worldwide",
  XE: "Europe",
  XU: "",
  XC: "Czechoslovakia",
  XG: "East Germany",
  SU: "Soviet Union",
  YU: "Yugoslavia",
  AN: "Netherlands Antilles",
};
const regions = new Intl.DisplayNames("en", { type: "region" });

/** As much of a date as is known. */
function written(date: string) {
  const [, month, day] = date.split("-");
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    ...(month && { month: "long" }),
    ...(day && { day: "numeric" }),
  });
}

/** What there is to say about a release, as terms and values. */
function detailsOf({ date, country, labels }: Edition) {
  return [
    ["Label", labels.map((l) => (l.catalog ? `${l.name} (${l.catalog})` : l.name)).join(", ")],
    ["Date", date && written(date)],
    ["Country", country && (AREAS[country] ?? regions.of(country))],
  ].filter(([, value]) => value);
}

function Released({ rows }: { rows: string[][] }) {
  return (
    <section className="flex flex-col gap-2" aria-label="First release">
      <h2 className="text-lg font-semibold">First release</h2>
      <dl className="border-t">
        {rows.map(([term, value]) => (
          <div key={term} className="flex items-baseline justify-between gap-3 border-b py-2 text-sm">
            <dt className="shrink-0">{term}</dt>
            <dd className="min-w-0 text-right text-xs text-muted-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** `renewed` counts the times the page was asked to update. */
export function Credits({ artist, album, renewed }: { artist: string; album: string; renewed: number }) {
  const load = useCallback(
    () => {
      const params = new URLSearchParams({ artist, album, ...(renewed && { refresh: String(renewed) }) });
      return fetch(`/api/library/about/credits?${params}`).then((r) => readJson<{ credits: Located[]; edition: Edition | null }>(r));
    },
    [artist, album, renewed],
  );
  const { data, error } = useLoaded(load);
  useEffect(() => {
    if (error && renewed) toast.error("Could not update credits");
  }, [error, renewed]);
  const [all, setAll] = useState(false);
  const credits = data?.credits ?? [];
  const released = data?.edition ? detailsOf(data.edition) : [];
  if (!credits.length && !released.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-6">
        {released.length > 0 && <Released rows={released} />}
        {credits.length > 0 && (
          <section className="flex flex-col gap-2" aria-label="Credits">
            <h2 className="text-lg font-semibold">Credits</h2>
            <ul className="border-t">
              {(all ? credits : credits.slice(0, FOLD_PEOPLE)).map((c) => (
                <li key={c.mbid} className="flex items-baseline justify-between gap-3 border-b py-2 text-sm">
                  {c.folder ? (
                    <SongContextMenu {...artistMenu(c.folder)}>
                      <Link href={libraryHref(c.folder)} className="shrink-0 underline underline-offset-4">{c.name}</Link>
                    </SongContextMenu>
                  ) : (
                    <a href={musicBrainzArtistUrl(c.mbid)} target="_blank" rel="noreferrer" className="shrink-0 hover:underline">{c.name}</a>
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
          </section>
        )}
      </div>
      <p className="text-xs text-muted-foreground">From MusicBrainz</p>
    </div>
  );
}
