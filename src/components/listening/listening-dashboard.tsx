import type { DashboardStats } from "@/lib/listening-api";
import { cn } from "@/lib/utils";
import { GenreChart } from "./genre-chart";
import { HourChart } from "./hour-chart";
import { PlaysChart } from "./plays-chart";
import { StatCards } from "./stat-cards";
import { TopLists } from "./top-lists";
import { WrappedHero } from "./wrapped-hero";

export function ListeningDashboard({ stats }: { stats: DashboardStats }) {
  const { series, bucket, byHour } = stats;
  if (stats.totals.plays === 0) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        No plays in this range yet.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <WrappedHero stats={stats} />
      {series && bucket && (
        <>
          <StatCards stats={{ totals: stats.totals, series, bucket }} />
          <PlaysChart series={series} bucket={bucket} />
        </>
      )}
      <div className={cn("grid gap-4", byHour && "lg:grid-cols-2")}>
        {byHour && <HourChart byHour={byHour} />}
        <GenreChart genres={stats.genres} />
      </div>
      <TopLists topArtists={stats.topArtists} topAlbums={stats.topAlbums} topSongs={stats.topSongs} />
    </div>
  );
}
