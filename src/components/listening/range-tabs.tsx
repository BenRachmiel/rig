"use client";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LISTENING_RANGES, type ListeningRange } from "@/lib/listening-api";

export function RangeTabs({ value, onChange }: { value: ListeningRange; onChange: (range: ListeningRange) => void }) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as ListeningRange)}>
      <TabsList>
        {LISTENING_RANGES.map((r) => (
          <TabsTrigger key={r.value} value={r.value}>{r.label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
