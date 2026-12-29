import { BorderLabel } from "@/components/ui/border-label";
import { cn } from "@/lib/utils";

/** Small capitals, as in the labels of what rises from the line. */
export const LABEL = "font-mono text-[10.5px] leading-4 font-medium uppercase tracking-[0.12em]";

interface RiseProps extends React.ComponentProps<"section"> {
  label: string;
  /** After the label, fainter. */
  detail?: string;
  /** At the other end of the top border. */
  actions: React.ReactNode;
}

/** Rises out of the desktop's line, on whose hairline it stands: the waveform shows through its foot, and can be reached there. */
export function Rise({ label, detail, actions, className, children, ...props }: RiseProps) {
  return (
    <section
      aria-label={label}
      className={cn(
        "pointer-events-none absolute bottom-[70px] flex flex-col rounded-t-xl border border-b-0 border-input bg-[linear-gradient(to_bottom,var(--background)_calc(100%-16px),transparent_0)] px-2 pt-2.5 pb-[22px] *:pointer-events-auto",
        "animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out motion-reduce:animate-none",
        className,
      )}
      {...props}
    >
      <BorderLabel className={cn(LABEL, "left-4 max-w-[60%] px-2")}>
        {label}
        {detail && <span className="text-muted-foreground"> · {detail}</span>}
      </BorderLabel>
      <div className={cn(LABEL, "absolute -top-2 right-3.5 z-10 flex h-4 items-center gap-1 bg-background px-2 text-muted-foreground")}>{actions}</div>
      {children}
    </section>
  );
}

/** A word to press in the top border. */
export function RiseAction(props: React.ComponentProps<"button">) {
  return <button className="-my-1 flex h-6 items-center uppercase transition-colors hover:text-foreground" {...props} />;
}
