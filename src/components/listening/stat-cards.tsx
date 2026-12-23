import { Card, CardContent } from "@/components/ui/card";
import type { ListeningStats } from "@/lib/listening-api";
import { formatListenTime } from "@/lib/listening-format";

export function StatCards({ totals }: { totals: ListeningStats["totals"] }) {
  const items = [
    { label: "Plays", value: totals.plays.toLocaleString() },
    { label: "Time listened", value: formatListenTime(totals.seconds) },
    { label: "Artists", value: totals.artists.toLocaleString() },
    { label: "Different songs", value: totals.songs.toLocaleString() },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value }) => (
        <Card key={label} size="sm">
          <CardContent className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
