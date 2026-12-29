"use client";

import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { DesktopBar } from "./desktop-bar";
import { PhoneConsole } from "./phone-console";

/** Playback and the way around, under every page. */
export function Controls() {
  return useMediaQuery(PHONE_QUERY) ? <PhoneConsole /> : <DesktopBar />;
}
