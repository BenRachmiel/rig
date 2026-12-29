import { useEffect, useRef } from "react";
import { animate } from "motion/react";

const PX_PER_S = 30;
/** At either end, and after being let go. */
const WAIT_MS = 2500;
/** What it stands still for: the events that begin it and end it. A finger that scrolls leaves as a pointer, not as a touch. */
const HOLDS = [
  ["pointerenter", "pointerleave"],
  ["focusin", "focusout"],
  ["touchstart", "touchend", "touchcancel"],
];

/**
 * Scrolls a line that is wider than its box slowly to its end and back, for as long as nobody points
 * at it, touches it or has it focused, and it is on screen. It can be scrolled by hand too, and goes on from there. Still when
 * the system asks for less motion. With `once` it stays at the start when back there. `tail` is how much of the end
 * is empty, for which alone it does not set off.
 */
export function useGlide<T extends HTMLElement>({ once = false, tail = 0 } = {}) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let glide: ReturnType<typeof animate> | undefined;
    let forth = true;
    let done = false;
    const holds = new Set<string>();
    const stop = () => {
      clearTimeout(timer);
      glide?.stop();
    };
    const go = () => {
      stop();
      if (holds.size || done) return;
      const end = el.scrollWidth - el.clientWidth;
      if (end <= tail) return;
      timer = setTimeout(() => {
        const from = el.scrollLeft;
        const to = forth ? end : 0;
        glide = animate(from, to, {
          duration: Math.abs(to - from) / PX_PER_S,
          ease: "linear",
          onUpdate: (left) => { el.scrollLeft = left; },
          onComplete: () => {
            forth = !forth;
            done = once && forth;
            go();
          },
        });
      }, WAIT_MS);
    };
    const size = new ResizeObserver(go);
    size.observe(el);
    // What is in it can grow too
    if (el.firstElementChild) size.observe(el.firstElementChild);
    const hold = (why: string) => {
      holds.add(why);
      stop();
    };
    const release = (why: string) => {
      holds.delete(why);
      go();
    };
    const sight = new IntersectionObserver(([entry]) => (entry.isIntersecting ? release : hold)("unseen"));
    sight.observe(el);
    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    for (const [begin, ...ends] of HOLDS) {
      el.addEventListener(begin, () => hold(begin), options);
      for (const end of ends) el.addEventListener(end, () => release(begin), options);
    }
    return () => {
      stop();
      size.disconnect();
      sight.disconnect();
      listeners.abort();
    };
  }, [once, tail]);
  return ref;
}
