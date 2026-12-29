import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useNavStore } from "@/stores/nav-store";

/** How far to scroll one way before the console goes or comes back: less is a finger that trembles. */
const TURN_PX = 24;
/** Near the top it is always there. */
const TOP_PX = 56;
/** So near the end counts as there: the browser rounds. */
const END_PX = 2;

/** Puts the phone's console away while its page is scrolled down, and back when scrolled up or at its end. For the element that scrolls. */
export function useMenuHiding<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const pathname = usePathname();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { hideMenu } = useNavStore.getState();
    hideMenu(false);
    // Going back to where a page was left scrolls it too, which nobody did by hand
    let byHand = false;
    /** The furthest point reached in the direction that keeps things as they are. */
    let turn = el.scrollTop;
    const onScroll = () => {
      // An iPhone scrolls past both ends and springs back
      const end = el.scrollHeight - el.clientHeight;
      const top = Math.max(0, Math.min(el.scrollTop, end));
      const hidden = useNavStore.getState().menuHidden;
      turn = !byHand ? top : hidden ? Math.max(turn, top) : Math.min(turn, top);
      const next = top > TOP_PX && top < end - END_PX && (hidden ? turn - top < TURN_PX : top - turn > TURN_PX);
      if (next === hidden) return;
      turn = top;
      hideMenu(next);
    };
    const onHand = () => { byHand = true; };
    el.addEventListener("scroll", onScroll, { passive: true });
    // Captured: some lists keep their touches to themselves
    for (const type of ["touchstart", "wheel"]) el.addEventListener(type, onHand, { passive: true, capture: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      for (const type of ["touchstart", "wheel"]) el.removeEventListener(type, onHand, { capture: true });
    };
  }, [pathname]);
  return ref;
}
