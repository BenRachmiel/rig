import { cn } from "@/lib/utils";

/** Small capitals, as labels in the controls have them. */
export const LABEL = "font-mono text-[10.5px] leading-4 font-medium uppercase tracking-[0.12em]";

/** Names a bordered box from within its top border. The box is `relative`; pass its background if that is another than the page's. */
export function BorderLabel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("absolute -top-2 left-3.5 max-w-[calc(100%-2.5rem)] truncate bg-background px-1.5 text-foreground", LABEL, className)}>
      {children}
    </span>
  );
}
