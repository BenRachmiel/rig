"use client";

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { ListeningStats } from "@/lib/listening-api";
import { formatBucket } from "@/lib/listening-format";

const config = { plays: { label: "Plays", color: "var(--chart-1)" } } satisfies ChartConfig;

export function PlaysChart({ series, bucket }: Pick<ListeningStats, "series" | "bucket">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Plays over time</CardTitle>
        <CardDescription>{bucket === "day" ? "Plays per day" : "Plays per month"}</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-52 w-full sm:h-64">
          <BarChart data={series} margin={{ left: 4, right: 24 }}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="bucket"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={28}
              padding={{ left: 8, right: 8 }}
              tickFormatter={(b: string) => formatBucket(b, bucket)}
            />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent labelFormatter={(b) => formatBucket(String(b), bucket, true)} />}
            />
            <Bar dataKey="plays" fill="var(--color-plays)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
