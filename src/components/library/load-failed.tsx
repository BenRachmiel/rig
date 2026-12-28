import { Button } from "@/components/ui/button";

/** Something that did not load, so that it does not pass for empty. */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <p className="flex items-center gap-3 text-sm text-muted-foreground" role="alert">
      Could not load {what}.
      <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onRetry}>Retry</Button>
    </p>
  );
}
