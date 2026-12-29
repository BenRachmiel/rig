import { useSyncExternalStore } from "react";
import { isMac } from "@/lib/shortcut";

const never = () => () => {};

/** Whether to name a Mac's keys. */
export const useMac = () => useSyncExternalStore(never, isMac, () => false);
