import { AudioLines, Loader2 } from "lucide-react";

/** What stands in a track row's number column: the number, or what is happening to the track. */
export function RowMark({ pending, current, children }: { pending: boolean; current: boolean; children: React.ReactNode }) {
  if (pending) return <Loader2 className="size-4 animate-spin" aria-label="Loading" />;
  return current ? <AudioLines className="size-4" aria-label="Now playing" /> : children;
}
