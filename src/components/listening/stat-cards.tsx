import { Card, CardContent } from "@/components/ui/card";
import type { ListeningStats } from "@/lib/listening-api";
import { listeningHighlights } from "@/lib/listening-highlights";
import { formatBucket } from "@/lib/listening-format";

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export function statTiles(stats: Pick<ListeningStats, "bucket" | "series" | "totals">) {
  const h = listeningHighlights(stats);
  const unit = h.unit;
  return [
    { label: `Active ${unit}s`, value: h.active.count.toLocaleString(), sub: `of ${h.active.of} in range` },
    { label: "Longest streak", value: plural(h.longestStreak, unit), sub: `in a row` },
    {
      label: `Busiest ${unit}`,
      value: h.busiest ? formatBucket(h.busiest.bucket, unit) : "–",
      sub: h.busiest ? plural(h.busiest.plays, "play") : "no plays yet",
    },
    { label: `Per active ${unit}`, value: Math.round(h.averagePerActive).toLocaleString(), sub: "plays on average" },
  ];
}

export function StatCards({ stats }: { stats: Pick<ListeningStats, "bucket" | "series" | "totals"> }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {statTiles(stats).map(({ label, value, sub }) => (
        <Card key={label} size="sm">
          <CardContent className="flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="truncate text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</span>
            <span className="text-xs text-muted-foreground">{sub}</span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
