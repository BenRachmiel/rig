import { useEffect, useRef } from "react";
import { BorderLabel, LABEL } from "@/components/ui/border-label";
import { cn } from "@/lib/utils";

interface RiseProps extends React.ComponentProps<"section"> {
  label: string;
  /** After the label, fainter. */
  detail?: string;
  /** At the other end of the top border. */
  actions: React.ReactNode;
}

/** Rises out of the desktop's line, with the keyboard, on whose hairline it stands: the waveform shows through its foot, and can be reached there. */
export function Rise({ label, detail, actions, className, children, ...props }: RiseProps) {
  const box = useRef<HTMLElement>(null);
  // Whatever had the keyboard gets it back, unless something else was given it
  useEffect(() => {
    const before = document.activeElement;
    (box.current!.querySelector("input") ?? box.current!).focus({ preventScroll: true });
    return () => {
      if (document.activeElement === document.body && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={label}
      className={cn(
        "pointer-events-none absolute outline-none bottom-[70px] flex flex-col rounded-t-xl border border-b-0 border-input bg-[linear-gradient(to_bottom,var(--background)_calc(100%-16px),transparent_0)] px-2 pt-2.5 pb-[22px] *:pointer-events-auto",
        "animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out motion-reduce:animate-none",
        className,
      )}
      {...props}
    >
      <BorderLabel className="max-w-[60%] px-2">
        {label}
        {detail && <span className="text-muted-foreground"> · {detail}</span>}
      </BorderLabel>
      <div className={cn(LABEL, "absolute -top-1.5 right-3.5 z-10 flex h-3 items-center gap-1 bg-background px-2 text-muted-foreground")}>{actions}</div>
      {children}
    </section>
  );
}

/** A word to press in the top border. */
export function RiseAction(props: React.ComponentProps<"button">) {
  return <button className="-my-1 flex h-6 items-center uppercase transition-colors hover:text-foreground" {...props} />;
}
