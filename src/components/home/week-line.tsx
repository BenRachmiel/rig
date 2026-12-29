"use client";

import { useCallback } from "react";
import Link from "next/link";
import { albumMenu, SongContextMenu } from "@/components/library/song-menu";
import { BorderLabel } from "@/components/ui/border-label";
import { useGlide } from "@/hooks/use-glide";
import { useLoaded } from "@/hooks/use-loaded";
import { albumIdHref } from "@/lib/album-path";
import type { ListeningStats } from "@/lib/listening";
import { listeningApi } from "@/lib/listening-api";
import { formatBucket, formatListenTime } from "@/lib/listening-format";
import { listeningHighlights } from "@/lib/listening-highlights";
import { pickTryOut } from "@/lib/try-out";

const loadWeek = () => listeningApi.get("7d");

/** What there is to say about a week, the plainest first. */
function factsOf(week: ListeningStats): string[] {
  const { plays, seconds } = week.totals;
  const { unit, active, busiest } = listeningHighlights(week);
  const artist = week.topArtists[0]?.name;
  const song = week.topSongs[0]?.title;
  return [
    formatListenTime(seconds),
    `${plays.toLocaleString()} ${plays === 1 ? "play" : "plays"}`,
    artist && `most played: ${artist}`,
    song && `top song: ${song}`,
    // Of one day there is nothing to compare
    active.count > 1 && busiest && `busiest day: ${formatBucket(busiest.bucket, unit, true)}`,
  ].filter((fact) => !!fact) as string[];
}

/** The last seven days in one line, and an album to try next; nothing at all when nothing was played. */
export function WeekLine() {
  const { data, error } = useLoaded(loadWeek);
  if (error || data?.totals.plays === 0) return null;
  return (
    <div className="relative flex items-center rounded-lg border font-mono text-xs text-muted-foreground transition-colors hover:border-foreground/40">
      <BorderLabel className="text-xs font-normal tracking-wider">Stats this week</BorderLabel>
      {/* Empty but as high until loaded, so that what is below stays where it is */}
      {data ? <Line week={data} /> : <span className="py-3.5">&nbsp;</span>}
    </div>
  );
}

function Line({ week }: { week: ListeningStats }) {
  const glide = useGlide<HTMLDivElement>();
  const { data: album } = useLoaded(useCallback(() => pickTryOut(week.topArtists.map((a) => a.name)), [week]));
  return (
    <>
      {/* Not a stop of its own for the Tab key, which a box that scrolls would be */}
      <div
        ref={glide}
        tabIndex={-1}
        className="min-w-0 flex-1 overflow-x-auto scrollbar-none [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)]"
      >
        <div className="relative w-max min-w-full whitespace-nowrap px-4.5 py-3.5">
          {/* Reaches over the whole line, but for the album */}
          <Link href="/stats" className="-outline-offset-1 after:absolute after:inset-0 hover:text-foreground">{factsOf(week).join(" · ")}</Link>
          {album && (
            <>
              {" · "}
              <SongContextMenu {...albumMenu(album.id, album.name)}>
                <Link href={albumIdHref(album.id)} className="relative z-10 -mx-2.5 -my-3.5 inline-block px-2.5 py-3.5 -outline-offset-8 text-foreground underline-offset-4 hover:underline">
                  Try out: {album.name} by {album.artist}
                </Link>
              </SongContextMenu>
            </>
          )}
        </div>
      </div>
      <Link href="/stats" aria-hidden tabIndex={-1} className="py-3.5 pr-3 hover:text-foreground">→</Link>
    </>
  );
}
