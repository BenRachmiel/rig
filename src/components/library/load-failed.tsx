import { Button } from "@/components/ui/button";

/** Something that did not load, so that it does not pass for empty. */
export function LoadFailed({ what, detail, onRetry }: { what: string; detail?: string; onRetry: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-3 text-sm break-words text-muted-foreground" role="alert">
      <span className="min-w-0">Could not load {what}{detail && `: ${detail}`}.</span>
      <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onRetry}>Retry</Button>
    </p>
  );
}
