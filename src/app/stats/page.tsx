import { Suspense } from "react";
import { StatsView } from "@/components/stats/stats-view";

export const metadata = { title: "Stats" };

export default function StatsPage() {
  return (
    <Suspense>
      <StatsView />
    </Suspense>
  );
}
