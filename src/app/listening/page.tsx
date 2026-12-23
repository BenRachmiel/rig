import { Suspense } from "react";
import { ListeningView } from "@/components/listening/listening-view";

export default function ListeningPage() {
  return (
    <Suspense>
      <ListeningView />
    </Suspense>
  );
}
