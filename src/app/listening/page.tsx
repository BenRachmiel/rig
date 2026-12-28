import { Suspense } from "react";
import { ListeningView } from "@/components/listening/listening-view";

export const metadata = { title: "Listening" };

export default function ListeningPage() {
  return (
    <Suspense>
      <ListeningView />
    </Suspense>
  );
}
