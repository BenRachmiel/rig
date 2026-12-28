import { Disc3 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Stands where there is no cover. Fills its parent, which must be `relative`. */
export function CoverPlaceholder({ className, ...props }: React.ComponentProps<typeof Disc3>) {
  return <Disc3 className={cn("absolute inset-0 m-auto size-1/3 max-h-12 max-w-12 text-muted-foreground/50", className)} {...props} />;
}
