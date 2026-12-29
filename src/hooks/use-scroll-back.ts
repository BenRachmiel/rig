import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { usePathname } from "next/navigation";

/** How long a page gets to load what it was scrolled to. */
const PATIENCE_MS = 3000;
const BY_HAND = ["wheel", "touchstart", "pointerdown", "keydown"];

/** Going back to a page finds it where it was left. The browser does that only for a page that scrolls the window. */
export function useScrollBack(ref: RefObject<HTMLElement | null>) {
  const pathname = usePathname();
  const tops = useRef(new Map<string, number>());
  const backTo = useRef<string>(undefined);

  useEffect(() => {
    const onPop = () => { backTo.current = window.location.pathname; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    const wanted = backTo.current === pathname ? tops.current.get(pathname) : undefined;
    backTo.current = undefined;
    if (!el) return;
    let frame = 0;
    let settled = !wanted;
    const until = performance.now() + PATIENCE_MS;
    const restore = () => {
      if (settled || !wanted) return;
      el.scrollTop = wanted;
      settled = el.scrollTop >= wanted - 1 || performance.now() > until;
      if (!settled) frame = requestAnimationFrame(restore);
    };
    restore();
    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    el.addEventListener("scroll", () => { if (settled) tops.current.set(pathname, el.scrollTop); }, options);
    for (const type of BY_HAND) el.addEventListener(type, () => { settled = true; }, options);
    return () => {
      cancelAnimationFrame(frame);
      listeners.abort();
    };
  }, [pathname, ref]);
}
