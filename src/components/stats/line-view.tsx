"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { Row } from "@/lib/stats/query";

export function LineView({ rows, label, format }: { rows: Row[]; label: string; format: (value: number) => string }) {
  const config = { value: { label, color: "var(--foreground)" } } satisfies ChartConfig;
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full sm:h-80">
      <LineChart data={rows} margin={{ left: 0, right: 16, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={format} />
        <ChartTooltip content={<ChartTooltipContent />} />
        {/* A single point has no line to draw, so it needs its dot */}
        <Line dataKey="value" stroke="var(--color-value)" strokeWidth={1.5} dot={rows.length < 2} isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
  );
}
