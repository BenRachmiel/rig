"use client";

import Link from "next/link";
import { useGlide } from "@/hooks/use-glide";
import { useLoaded } from "@/hooks/use-loaded";
import type { ListeningStats } from "@/lib/listening";
import { listeningApi } from "@/lib/listening-api";
import { formatBucket, formatListenTime } from "@/lib/listening-format";
import { listeningHighlights } from "@/lib/listening-highlights";

const loadWeek = () => listeningApi.get("7d");

/** What there is to say about a week, the plainest first. */
function factsOf(week: ListeningStats): string[] {
  const { plays, seconds } = week.totals;
  const { unit, active, busiest, longestStreak } = listeningHighlights(week);
  const artist = week.topArtists[0]?.name;
  const song = week.topSongs[0]?.title;
  return [
    formatListenTime(seconds),
    `${plays.toLocaleString()} ${plays === 1 ? "play" : "plays"}`,
    artist && `most played: ${artist}`,
    song && `top song: ${song}`,
    // Of one day there is nothing to compare
    active.count > 1 && busiest && `busiest day: ${formatBucket(busiest.bucket, unit, true)}`,
    longestStreak > 1 && `${longestStreak} days in a row`,
  ].filter((fact) => !!fact) as string[];
}

/** The last seven days in one line; nothing at all when nothing was played. */
export function WeekLine() {
  const { data } = useLoaded(loadWeek);
  return data?.totals.plays ? <Line facts={factsOf(data)} /> : null;
}

function Line({ facts }: { facts: string[] }) {
  const glide = useGlide<HTMLDivElement>();
  return (
    <Link
      href="/stats"
      className="relative flex items-center rounded-lg border py-3.5 pr-3 font-mono text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
    >
      <span className="absolute -top-2 left-3 bg-background px-1.5 uppercase tracking-wider text-foreground">Stats this week</span>
      {/* Not a stop of its own for the Tab key, which a box that scrolls would be */}
      <div
        ref={glide}
        tabIndex={-1}
        className="min-w-0 flex-1 overflow-x-auto scrollbar-none [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)]"
      >
        <span className="inline-block whitespace-nowrap px-4.5">{facts.join(" · ")}</span>
      </div>
      <span aria-hidden>→</span>
    </Link>
  );
}
