"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { NetBar } from "@/components/layout/net-bar";
import { Sidebar } from "@/components/layout/sidebar";
import { AccountNotice } from "@/components/layout/account-notice";
import { useMe } from "@/hooks/use-me";
import { Toaster } from "@/components/ui/sonner";
import { PlaybackProvider } from "@/contexts/playback-context";
import { ReverbSessionProvider } from "@/contexts/reverb-session-context";
import { MiniPlayer } from "@/components/playback/mini-player";
import { SettingsSheet } from "@/components/layout/settings-sheet";
import { useSettingsStore } from "@/stores/settings-store";
import { usePlaybackStore } from "@/stores/playback-store";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js");
    }
  }, []);

  // Say so when the connection goes: what is cached still plays, nothing new loads
  useEffect(() => {
    const id = "network";
    const offline = () => toast.warning("You're offline. Playback needs a connection.", { id, duration: Infinity });
    const online = () => toast.success("Back online", { id, duration: 2000 });
    if (!navigator.onLine) offline();
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);

  // Keep page content clear of the mobile bottom bar and mini player
  const isReverb = usePathname().startsWith("/reverb");
  const miniPlayer = usePlaybackStore((s) => !!s.track);

  // Theme application
  const theme = useSettingsStore((s) => s.theme);
  useEffect(() => {
    const html = document.documentElement;

    const setThemeColor = (color: string) => {
      // Update all existing theme-color meta tags
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      if (metas.length > 0) {
        metas.forEach((m) => {
          m.removeAttribute("media");
          m.setAttribute("content", color);
        });
      } else {
        const m = document.createElement("meta");
        m.name = "theme-color";
        m.content = color;
        document.head.appendChild(m);
      }
    };

    const apply = (dark: boolean) => {
      html.classList.toggle("dark", dark);
      setThemeColor(dark ? "#000000" : "#ffffff");
    };

    if (theme === "dark") {
      apply(true);
    } else if (theme === "light") {
      apply(false);
    } else {
      // system
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme]);

  const me = useMe();
  if (me && me.status !== "active") return <AccountNotice me={me} />;

  return (
    <PlaybackProvider>
      <ReverbSessionProvider>
        <NetBar />
        <Sidebar />
        <main
          className={cn(
            "flex-1 overflow-auto",
            !isReverb && (miniPlayer ? "max-[861px]:pb-32" : "max-[861px]:pb-14"),
          )}
        >
          {children}
        </main>
        <MiniPlayer />
        <SettingsSheet />
        <Toaster />
      </ReverbSessionProvider>
    </PlaybackProvider>
  );
}
