// All three: react-swipeable acts on a move even when it never saw the start
const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend"] as const;

/** Ref callback: keeps the page's swipe gestures from swallowing a scroll or drag that starts here. */
export function keepTouches(el: HTMLElement | null) {
  const stop = (e: Event) => e.stopPropagation();
  TOUCH_EVENTS.forEach((type) => el?.addEventListener(type, stop, { passive: true }));
  return () => TOUCH_EVENTS.forEach((type) => el?.removeEventListener(type, stop));
}
