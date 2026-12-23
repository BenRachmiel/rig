"use client";

import { Bar, BarChart, Cell, XAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatHour, formatHourShort, peakHour } from "@/lib/listening-format";

const config = { plays: { label: "Plays", color: "var(--chart-2)" } } satisfies ChartConfig;
const LABELLED_HOURS = [0, 6, 12, 18];

export function HourChart({ byHour }: { byHour: number[] }) {
  const peak = peakHour(byHour);
  const data = byHour.map((plays, hour) => ({ hour, plays }));
  return (
    <Card>
      <CardHeader>
        <CardTitle>When you listen</CardTitle>
        <CardDescription>{peak === null ? "Plays by hour of day" : `Busiest around ${formatHour(peak)}`}</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-44 w-full">
          <BarChart data={data} margin={{ left: 4, right: 24 }}>
            <XAxis
              dataKey="hour"
              ticks={LABELLED_HOURS}
              interval={0}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              padding={{ left: 8, right: 8 }}
              tickFormatter={(h: number) => formatHourShort(h)}
            />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent labelFormatter={(_, p) => formatHour(p[0]?.payload.hour)} />}
            />
            <Bar dataKey="plays" radius={[3, 3, 0, 0]}>
              {data.map((d) => (
                <Cell key={d.hour} fill={d.hour === peak ? "var(--chart-1)" : "var(--color-plays)"} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
