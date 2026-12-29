import { useRef } from "react";
import { animate, type MotionValue } from "motion/react";
import { useSwipeable, type SwipeEventData } from "react-swipeable";
import { useFullPlayer } from "@/hooks/use-full-player";
import { menuOpen } from "@/lib/menu-open";

/** Less is a tap. Just past where the long press is given up, so that a touch is never both. */
const DRAG_PX = 11;
/** How far up opens the player. */
const OPEN_PX = 40;
/** What is dragged up follows the finger by this share, to say where it leads. */
const LIFT = 0.4;
const LIFT_MAX_PX = 28;

/** What dragging the song sideways does. */
export interface Sideways {
  move: (e: SwipeEventData) => void;
  end: (e: SwipeEventData) => void;
  /** The system took the touch over. */
  cancel: () => void;
}

/** Drags on the song of the console: up opens the player, sideways is for the caller. The way it sets off is the way it stays. */
export function useSongTouch({ move, end, cancel }: Sideways, lift: MotionValue<number>) {
  const { open } = useFullPlayer();
  const axis = useRef<"x" | "y" | null>(null);
  const dragged = useRef(false);
  const settle = () => { animate(lift, 0, { duration: 0.2 }); };
  const swipe = useSwipeable({
    delta: DRAG_PX,
    preventScrollOnSwipe: true,
    onTouchStartOrOnMouseDown: () => { axis.current = null; },
    onSwipeStart: ({ absX, absY }) => {
      dragged.current = true;
      if (!menuOpen()) axis.current = absX > absY ? "x" : "y";
    },
    onSwiping: (e) => {
      if (axis.current === "x") move(e);
      else if (axis.current === "y") lift.set(Math.max(-LIFT_MAX_PX, Math.min(0, e.deltaY * LIFT)));
    },
    onSwiped: (e) => {
      if (axis.current === "x") end(e);
      else if (axis.current === "y") {
        settle();
        if (e.deltaY < -OPEN_PX) open();
      }
    },
  });
  return {
    ...swipe,
    onTouchCancel: () => {
      if (axis.current === "x") cancel();
      settle();
      axis.current = null;
    },
    // A short drag can still count as a click
    onPointerDownCapture: () => { dragged.current = false; },
    onClickCapture: (e: React.MouseEvent) => { if (dragged.current) e.stopPropagation(); },
  };
}
