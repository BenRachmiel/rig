import type { ListeningStats } from "./listening-api";

export interface ListeningHighlights {
  unit: "day" | "month";
  active: { count: number; of: number };
  longestStreak: number;
  busiest: { bucket: string; plays: number } | null;
  averagePerActive: number;
}

/** Habit-style numbers derived from the zero-filled series (the hero covers the raw totals). */
export function listeningHighlights({ bucket, series, totals }: Pick<ListeningStats, "bucket" | "series" | "totals">): ListeningHighlights {
  let activeCount = 0;
  let streak = 0;
  let longestStreak = 0;
  let busiest: ListeningHighlights["busiest"] = null;

  for (const p of series) {
    if (p.plays > 0) {
      activeCount++;
      longestStreak = Math.max(longestStreak, ++streak);
      if (!busiest || p.plays > busiest.plays) busiest = { bucket: p.bucket, plays: p.plays };
    } else {
      streak = 0;
    }
  }

  return {
    unit: bucket,
    active: { count: activeCount, of: series.length },
    longestStreak,
    busiest,
    averagePerActive: activeCount ? totals.plays / activeCount : 0,
  };
}
