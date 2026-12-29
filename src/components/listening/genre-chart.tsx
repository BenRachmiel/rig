"use client";

import { Cell, Pie, PieChart } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { DashboardStats } from "@/lib/listening-api";

const SLICES = 5;
const config = { plays: { label: "Plays" } } satisfies ChartConfig;

/** Top genres as slices, everything else folded into one muted "Other" slice. */
export function genreSlices(genres: DashboardStats["genres"]) {
  const top = genres.slice(0, SLICES).map((g, i) => ({ ...g, fill: `var(--chart-${i + 1})` }));
  const other = genres.slice(SLICES).reduce((n, g) => n + g.plays, 0);
  return other > 0 ? [...top, { name: "Other", plays: other, fill: "color-mix(in oklab, var(--muted-foreground) 40%, transparent)" }] : top;
}

export function GenreChart({ genres }: { genres: DashboardStats["genres"] }) {
  const slices = genreSlices(genres);
  const total = slices.reduce((n, s) => n + s.plays, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Genres</CardTitle>
        <CardDescription>Share of plays</CardDescription>
      </CardHeader>
      {/* Side by side only where the names still fit beside the ring */}
      <CardContent className="@container">
        <div className="flex flex-col items-center gap-4 @xs:flex-row">
          <ChartContainer config={config} className="aspect-square h-40 shrink-0 sm:h-44">
            <PieChart>
              <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="name" />} />
              <Pie data={slices} dataKey="plays" nameKey="name" innerRadius="58%" strokeWidth={2}>
                {slices.map((s) => (
                  <Cell key={s.name} fill={s.fill} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <ul className="flex w-full min-w-0 flex-col gap-1.5 text-sm @xs:flex-1">
            {slices.map((s) => (
              <li key={s.name} className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.fill }} />
                <span className="truncate">{s.name}</span>
                <span className="ml-auto tabular-nums text-muted-foreground">{Math.round((s.plays / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
