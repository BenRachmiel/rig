"use client";

import { useLayoutEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { RidgeHero } from "@/components/home/ridge-hero";
import { WeekLine } from "@/components/home/week-line";
import { LibraryHeader } from "@/components/library/library-header";
import { SearchField } from "@/components/library/search-field";
import { SearchResults } from "@/components/library/search-results";
import { useLibraryStore } from "@/stores/library-store";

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
    main.scrollTop = home ? 0 : useLibraryStore.getState().scrollTop;
    if (home) return;
    const save = () => useLibraryStore.getState().setScrollTop(main.scrollTop);
    main.addEventListener("scroll", save, { passive: true });
    return () => main.removeEventListener("scroll", save);
  }, [home]);

  const type = (wanted: string) => {
    const { setQuery, setScrollTop } = useLibraryStore.getState();
    setQuery(wanted);
    if (!home || leaving) return;
    setScrollTop(0);
    startLeaving(() => router.push("/library"));
  };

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
        className="relative z-10"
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
