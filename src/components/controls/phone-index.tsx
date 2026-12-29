import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Settings, type LucideIcon } from "lucide-react";
import { BorderLabel } from "@/components/ui/border-label";
import { cn } from "@/lib/utils";
import { useLibraryStore } from "@/stores/library-store";
import { useNavStore } from "@/stores/nav-store";
import { usePlaces } from "./places";

const FOCUS = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
const TILE = cn("flex h-21 max-[359px]:h-17 flex-col items-start justify-between border-l border-foreground/15 px-3.5 pt-3.5 pb-3 text-left first:border-l-0", FOCUS);

function Tile({ icon: Icon, label, hint }: { icon: LucideIcon; label: string; hint: string }) {
  return (
    <>
      <Icon className="size-5 shrink-0 stroke-[1.75]" />
      <span>
        <span className="block font-mono text-[11px] leading-[14px] font-medium tracking-[0.08em] uppercase">{label}</span>
        <span className="mt-[3px] block max-[359px]:hidden text-[11.5px] leading-[15px] text-muted-foreground">{hint}</span>
      </span>
    </>
  );
}

/** The places of not every day, and the search: what the console grows upward to show. */
export function PhoneIndex({ onLeave }: { onLeave: () => void }) {
  const { rest } = usePlaces();
  const router = useRouter();
  const openSettings = useNavStore((s) => s.openSettings);
  const wantSearch = useLibraryStore((s) => s.wantSearch);
  return (
    <>
      <BorderLabel className="bg-popover">Index</BorderLabel>
      <div className="grid auto-cols-fr grid-flow-col">
        {rest.map(({ href, label, icon, hint, here }) => (
          <Link key={href} href={href} onClick={onLeave} aria-current={here ? "page" : undefined} className={TILE}><Tile icon={icon} label={label} hint={hint} /></Link>
        ))}
        <button onClick={() => { onLeave(); openSettings(); }} className={TILE}><Tile icon={Settings} label="Settings" hint="Theme, playback" /></button>
      </div>
      <button
        onClick={() => {
          onLeave();
          wantSearch(true);
          router.push("/library");
        }}
        className={cn("flex h-13 w-full items-center gap-3 border-t border-foreground/15 px-3.5 text-[15px] text-muted-foreground", FOCUS)}
      >
        <Search className="size-4.5 shrink-0 stroke-[1.75]" />
        Search the library…
        <span aria-hidden className="ml-auto font-mono text-[10.5px] font-medium tracking-[0.1em] uppercase">In library</span>
      </button>
    </>
  );
}
