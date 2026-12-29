"use client";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LISTENING_RANGES, type ListeningRange } from "@/lib/listening-api";

export function RangeTabs({ value, onChange }: { value: ListeningRange; onChange: (range: ListeningRange) => void }) {
  return (
    <Tabs className="max-w-full" value={value} onValueChange={(v) => onChange(v as ListeningRange)}>
      {/* Scrolls where the five do not fit, as in the preview on a narrow phone */}
      <TabsList className="max-w-full justify-start overflow-x-auto">
        {LISTENING_RANGES.map((r) => (
          <TabsTrigger key={r.value} value={r.value}>{r.label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
