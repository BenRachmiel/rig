/** What a menu is about, as far as it can be seen, and where the finger is on it. */
export interface Held {
  top: number;
  bottom: number;
  left: number;
  width: number;
  radius: string;
  finger: number;
}

/** The edge a menu is set against, and the side of it that it is on. */
export interface Place {
  side: "top" | "bottom";
  y: number;
}

/** Between a menu and what it is about. */
export const GAP_PX = 8;
/** To the edges of the screen. */
export const EDGE_PX = 12;
/** What a finger hides around its middle. */
const FINGER_PX = 24;
const RADIUS = "8px";

/** Above the thing where the menu fits, else above the finger, else below the thing; where it fits nowhere, at the roomiest. */
export function placeOnPhone({ top, bottom, finger }: Pick<Held, "top" | "bottom" | "finger">, height: number, screen: number): Place {
  const above = finger - FINGER_PX;
  const places = [
    { room: top, side: "top", y: top },
    { room: above, side: "top", y: above },
    { room: screen - bottom, side: "bottom", y: bottom },
  ] as const;
  const needed = height + GAP_PX + EDGE_PX;
  const { side, y } = places.find((p) => p.room >= needed) ?? places.reduce((a, b) => (b.room > a.room ? b : a));
  return { side, y };
}

/** The part of a thing that is neither scrolled out of sight nor under something else. */
export function visibleRect(thing: HTMLElement, event: Event): Held {
  const rect = thing.getBoundingClientRect();
  const { clientX, clientY } = "touches" in event ? (event as TouchEvent).touches[0] : (event as MouseEvent);
  const sees = (y: number) => thing.contains(document.elementFromPoint(clientX, y));
  let { top, bottom } = rect;
  while (top < clientY && !sees(top + 1)) top++;
  while (bottom > clientY && !sees(bottom - 1)) bottom--;
  const radius = getComputedStyle(thing).borderRadius;
  return { top, bottom, left: rect.left, width: rect.width, radius: radius === "0px" ? RADIUS : radius, finger: clientY };
}
