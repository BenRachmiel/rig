import { cn } from "@/lib/utils";

/** Names a bordered box from within its top border. The box is `relative`; pass its background if that is another than the page's. */
export function BorderLabel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("absolute -top-2 left-3 max-w-[calc(100%-2.5rem)] truncate bg-background px-1.5 font-mono text-xs uppercase tracking-wider text-foreground", className)}>
      {children}
    </span>
  );
}
