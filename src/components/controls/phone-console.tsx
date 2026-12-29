"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValue } from "motion/react";
import { Ellipsis, X } from "lucide-react";
import { usePlayback } from "@/contexts/playback-context";
import { useBackCloses } from "@/hooks/use-back-closes";
import { useFullPlayer } from "@/hooks/use-full-player";
import { cn } from "@/lib/utils";
import { useNavStore } from "@/stores/nav-store";
import { RowWord } from "./parts";
import { PhoneDisplay } from "./phone-display";
import { PhoneIndex } from "./phone-index";
import { PhonePill } from "./phone-pill";
import { usePlaces } from "./places";

const MOVE = "transition-[translate,scale,opacity] duration-300 ease-out motion-reduce:transition-none";
const GONE = "pointer-events-none opacity-0";
const BOX = "border border-foreground/15 bg-popover/95 backdrop-blur-lg shadow-[0_10px_30px_rgb(0_0_0/0.16)] dark:shadow-[0_12px_36px_rgb(0_0_0/0.75)]";
const KEY = "h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

/** Everything at the bottom of a phone: what is on and the way around, or a pill of it while the page is scrolled down. */
export function PhoneConsole() {
  const { song } = usePlayback();
  const player = useFullPlayer();
  const pathname = usePathname();
  const { main, rest } = usePlaces();
  const hidden = useNavStore((s) => s.menuHidden);
  const hideMenu = useNavStore((s) => s.hideMenu);
  const lift = useMotionValue(0);
  // It covers the page that a link in it leads to
  const [indexOn, setIndexOn] = useState<string | null>(null);
  const indexOpen = indexOn === pathname;
  const closeIndex = () => setIndexOn(null);
  // Nor is it still there when the player closes
  if (player.isOpen && indexOn) closeIndex();
  useBackCloses(indexOpen, closeIndex);

  return (
    <>
      <div onClick={closeIndex} className={cn("fixed inset-0 z-30 touch-none bg-background/80", MOVE, !indexOpen && GONE)} />
      <motion.div
        style={{ y: lift }}
        onKeyDown={(e) => { if (e.key === "Escape") closeIndex(); }}
        className="pointer-events-none fixed inset-x-3 bottom-(--console-bottom) z-30 mx-auto max-w-lg"
      >
        {song && (
          <div inert={!hidden} className={cn("absolute inset-x-0 bottom-0 flex justify-center", MOVE, !hidden && cn(GONE, "scale-125"))}>
            <PhonePill song={song} lift={lift} className={cn(BOX, hidden && "pointer-events-auto")} />
          </div>
        )}
        <div className={cn("relative origin-bottom", MOVE, hidden ? cn(GONE, "translate-y-3 scale-90") : "pointer-events-auto")}>
          {/* Behind the console, whose foot it shares */}
          <div
            id="index"
            role="group"
            aria-label="Index"
            inert={!indexOpen}
            className={cn("absolute inset-x-0 bottom-full rounded-t-[14px]", BOX, "border-b-0 bg-popover", MOVE, !indexOpen && cn(GONE, "translate-y-10"))}
          >
            <PhoneIndex onLeave={closeIndex} />
          </div>
          <div className={cn("group/console relative rounded-[14px]", BOX, indexOpen && "rounded-t-none bg-popover shadow-none dark:shadow-none")}>
            {song && <div role="region" aria-label="Player" inert={hidden} className="border-b border-foreground/15"><PhoneDisplay song={song} lift={lift} /></div>}
            {/* Over the border at its foot, where the lit mark goes */}
            <nav
              aria-label="Main"
              onFocus={() => hideMenu(false)}
              className={cn("-mb-px flex h-11 transition-opacity group-has-data-scrub/console:opacity-30", !song && "h-11.5")}
            >
              {main.map(({ href, label, here }) => (
                <Link key={href} href={href} onClick={closeIndex} aria-current={here ? "page" : undefined} className={cn("flex flex-1 justify-center max-[360px]:flex-auto", KEY)}>
                  <RowWord on={here}>{label}</RowWord>
                </Link>
              ))}
              <button
                onClick={() => setIndexOn(indexOpen ? null : pathname)}
                aria-label={indexOpen ? "Close the index" : "More places and search"}
                aria-expanded={indexOpen}
                aria-controls="index"
                className={cn("flex w-14 justify-center rounded-br-[13px] border-l border-foreground/15", KEY)}
              >
                <RowWord on={!indexOpen && rest.some((p) => p.here)}>{indexOpen ? <X className="size-5 stroke-[1.75]" /> : <Ellipsis className="size-5 stroke-[1.75]" />}</RowWord>
              </button>
            </nav>
          </div>
        </div>
      </motion.div>
    </>
  );
}
