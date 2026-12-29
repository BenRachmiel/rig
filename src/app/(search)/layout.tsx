"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { RidgeHero } from "@/components/home/ridge-hero";
import { WeekLine } from "@/components/home/week-line";
import { LibraryHeader } from "@/components/library/library-header";
import { SearchField } from "@/components/library/search-field";
import { SearchResults } from "@/components/library/search-results";
import { useLibraryStore } from "@/stores/library-store";

const AT_THE_WHEEL = ["wheel", "touchstart", "pointerdown", "keydown"];

/**
 * Around the home page and the library, which share one search field. Typing in it at home leads to the library,
 * where searches live: the field stays the same element, so it keeps the focus and the phone's keyboard, and
 * glides to its new place.
 */
export default function SearchLayout({ children }: { children: React.ReactNode }) {
  const home = usePathname() === "/";
  const router = useRouter();
  const [leaving, startLeaving] = useTransition();
  const reduce = useReducedMotion();
  const query = useLibraryStore((s) => s.query);
  const root = useRef<HTMLDivElement>(null);

  // The app scrolls <main>, not the window, so the browser cannot restore this itself
  useLayoutEffect(() => {
    const main = root.current?.closest("main");
    if (!main) return;
    if (home) {
      main.scrollTop = 0;
      return;
    }
    const { scrollTop: wanted, setScrollTop } = useLibraryStore.getState();
    // Until what was there has loaded again the page can be too short to go back to it
    let settled = false;
    const restore = () => {
      if (settled) return;
      main.scrollTop = wanted;
      settled = main.scrollTop >= wanted - 1;
    };
    restore();
    const size = new ResizeObserver(restore);
    size.observe(root.current!);
    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    main.addEventListener("scroll", () => { if (settled) setScrollTop(main.scrollTop); }, options);
    for (const type of AT_THE_WHEEL) main.addEventListener(type, () => { settled = true; }, options);
    return () => {
      size.disconnect();
      listeners.abort();
    };
  }, [home]);

  // At home at once, within the tap that asked: an iPhone brings up its keyboard for nothing later
  const searchWanted = useLibraryStore((s) => s.searchWanted);
  useEffect(() => {
    if (!searchWanted) return;
    const { setScrollTop, wantSearch } = useLibraryStore.getState();
    const field = root.current!.querySelector("input")!;
    setScrollTop(0);
    root.current!.closest("main")!.scrollTop = 0;
    field.focus({ preventScroll: true });
    if (home) return;
    // What was searched for last goes with the first letter typed
    field.select();
    wantSearch(false);
  }, [searchWanted, home]);

  const type = (wanted: string) => {
    const { setQuery, setScrollTop } = useLibraryStore.getState();
    setQuery(wanted);
    if (!home || leaving) return;
    setScrollTop(0);
    startLeaving(() => router.push("/library"));
  };

  // On a slow connection something can be typed before the page is ready to hear of it
  const catchUp = useEffectEvent(() => {
    const typed = root.current?.querySelector("input")?.value;
    if (home && typed) type(typed);
  });
  useEffect(() => catchUp(), []);

  return (
    <div ref={root} className="page flex flex-col gap-4">
      {home ? (
        <div className="flex flex-col gap-8">
          <h1 className="sr-only">Home</h1>
          <RidgeHero />
          <WeekLine />
        </div>
      ) : (
        <LibraryHeader />
      )}
      {/* Only a change of page moves it, not something loading above it */}
      <motion.div
        layout={reduce ? false : "position"}
        layoutDependency={home}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="relative z-10 rounded-lg bg-background"
      >
        {/* What was last searched for belongs to the library, and is not shown at home */}
        <SearchField query={home && !leaving ? "" : query} onQuery={type} />
      </motion.div>
      <div key={home ? "home" : "library"} className="flex flex-col gap-4 animate-in fade-in duration-300">
        {!home && query.trim() ? <SearchResults query={query.trim()} /> : children}
      </div>
    </div>
  );
}
