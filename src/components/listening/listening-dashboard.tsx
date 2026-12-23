import type { ListeningStats } from "@/lib/listening-api";
import { GenreChart } from "./genre-chart";
import { HourChart } from "./hour-chart";
import { PlaysChart } from "./plays-chart";
import { StatCards } from "./stat-cards";
import { TopLists } from "./top-lists";
import { WrappedHero } from "./wrapped-hero";

export function ListeningDashboard({ stats }: { stats: ListeningStats }) {
  if (stats.totals.plays === 0) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        No plays in this range yet. They show up here as you listen.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <WrappedHero stats={stats} />
      <StatCards totals={stats.totals} />
      <PlaysChart series={stats.series} bucket={stats.bucket} />
      <div className="grid gap-4 lg:grid-cols-2">
        <HourChart byHour={stats.byHour} />
        <GenreChart genres={stats.genres} />
      </div>
      <TopLists topArtists={stats.topArtists} topAlbums={stats.topAlbums} topSongs={stats.topSongs} />
    </div>
  );
}
