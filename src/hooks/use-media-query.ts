import { useSyncExternalStore } from "react";

export const DESKTOP_QUERY = "(min-width: 861px)";
/** Fingers. */
export const COARSE_QUERY = "(pointer: coarse)";
/** Its opposite, so that the breakpoint is written once. */
export const PHONE_QUERY = `not all and ${DESKTOP_QUERY}`;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
