"use client";

import Link from "next/link";
import { listeningApi } from "@/lib/listening-api";
import { formatListenTime } from "@/lib/listening-format";
import { useLoaded } from "./use-loaded";

const loadWeek = () => listeningApi.get("7d");

/** The last seven days in one line; nothing at all when nothing was played. */
export function WeekLine() {
  const { data } = useLoaded(loadWeek);
  if (!data?.totals.plays) return null;
  const { plays, seconds } = data.totals;
  const artist = data.topArtists[0]?.name;
  return (
    <Link
      href="/listening"
      className="flex items-center gap-4 md:gap-7 border-y py-3 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      <span className="shrink-0 uppercase text-foreground">This week</span>
      <span className="shrink-0">{formatListenTime(seconds)}</span>
      <span className="shrink-0">{plays.toLocaleString()} {plays === 1 ? "play" : "plays"}</span>
      {artist && <span className="truncate">mostly {artist}</span>}
      <span className="ml-auto shrink-0">
        <span className="hidden md:inline">listening </span>→
      </span>
    </Link>
  );
}
