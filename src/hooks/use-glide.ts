import { useEffect, useRef } from "react";
import { animate } from "motion/react";

const PX_PER_S = 30;
/** At either end, and after being let go. */
const WAIT_MS = 2500;
const HOLD = ["mouseenter", "focusin", "touchstart"];
const LET_GO = ["mouseleave", "focusout", "touchend", "touchcancel"];

/**
 * Scrolls a line that is wider than its box slowly to its end and back, for as long as nobody points
 * at it, touches it or has it focused. It can be scrolled by hand too, and goes on from there. Still when
 * the system asks for less motion.
 */
export function useGlide<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let glide: ReturnType<typeof animate> | undefined;
    let forth = true;
    const stop = () => {
      clearTimeout(timer);
      glide?.stop();
    };
    const go = () => {
      stop();
      const end = el.scrollWidth - el.clientWidth;
      if (end <= 0) return;
      timer = setTimeout(() => {
        const from = el.scrollLeft;
        const to = forth ? end : 0;
        glide = animate(from, to, {
          duration: Math.abs(to - from) / PX_PER_S,
          ease: "linear",
          onUpdate: (left) => { el.scrollLeft = left; },
          onComplete: () => {
            forth = !forth;
            go();
          },
        });
      }, WAIT_MS);
    };
    const size = new ResizeObserver(go);
    size.observe(el);
    // What is in it can grow too
    if (el.firstElementChild) size.observe(el.firstElementChild);
    HOLD.forEach((type) => el.addEventListener(type, stop, { passive: true }));
    LET_GO.forEach((type) => el.addEventListener(type, go, { passive: true }));
    return () => {
      stop();
      size.disconnect();
      HOLD.forEach((type) => el.removeEventListener(type, stop));
      LET_GO.forEach((type) => el.removeEventListener(type, go));
    };
  }, []);
  return ref;
}
