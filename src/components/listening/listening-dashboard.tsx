import type { ListeningStats } from "@/lib/listening-api";
import { WrappedHero } from "./wrapped-hero";

/** Placeholder layout; the real dashboard replaces this. */
export function ListeningDashboard({ stats }: { stats: ListeningStats }) {
  if (stats.totals.plays === 0) {
    return <p className="text-sm text-muted-foreground">No plays in this range yet. They appear as you listen.</p>;
  }
  const hours = Math.round(stats.totals.seconds / 360) / 10;
  return (
    <div className="text-sm">
      <WrappedHero stats={stats} />
      <p>{stats.totals.plays} plays · {hours} hours · {stats.totals.artists} artists</p>
    </div>
  );
}
