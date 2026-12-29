"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { NetBar } from "@/components/layout/net-bar";
import { AccountNotice } from "@/components/layout/account-notice";
import { useFullPlayer } from "@/hooks/use-full-player";
import { useMe } from "@/hooks/use-me";
import { useMenuHiding } from "@/hooks/use-menu-hiding";
import { useScrollBack } from "@/hooks/use-scroll-back";
import { Toaster } from "@/components/ui/sonner";
import { PlaybackProvider } from "@/contexts/playback-context";
import { ReverbSessionProvider } from "@/contexts/reverb-session-context";
import { AddToPlaylist } from "@/components/playlists/add-to-playlist";
import { Controls } from "@/components/controls/controls";
import { FullPlayer } from "@/components/reverb/full-player";
import { SettingsSheet } from "@/components/layout/settings-sheet";
import { cn } from "@/lib/utils";
import { usePlaybackStore } from "@/stores/playback-store";
import { useSettingsStore } from "@/stores/settings-store";

/** A public page is drawn bare: the shell asks the API who is there, plays, and installs a service worker. */
export function AppShell({ children }: { children: React.ReactNode }) {
  if (usePathname().startsWith("/s/")) return children;
  return (
    <>
      {/* Fetched with cookies: without them oauth2-proxy answers with a login redirect.
          Next's metadata.manifest can't ask for that. */}
      <link rel="manifest" href="/manifest.json" crossOrigin="use-credentials" />
      <SignedInShell>{children}</SignedInShell>
    </>
  );
}

function SignedInShell({ children }: { children: React.ReactNode }) {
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

  const main = useMenuHiding<HTMLElement>();
  useScrollBack(main);
  const song = usePlaybackStore((s) => s.song);
  const { isOpen: playerOpen } = useFullPlayer();
  const me = useMe();
  if (me && me.status !== "active") return <AccountNotice me={me} />;

  return (
    <PlaybackProvider>
      <ReverbSessionProvider>
        <NetBar />
        {/* What the full player covers is not there for the Tab key or a screen reader either */}
        <div className="contents" inert={playerOpen}>
          {/* It reaches under the phone's console, and up to the fade into the desktop's line: its end can be scrolled clear of both */}
          <main
            ref={main}
            className={cn("min-h-0 flex-1 overflow-auto pb-(--room) min-[861px]:pb-8", song ? "max-[861px]:[--room:var(--console-room)]" : "max-[861px]:[--room:var(--console-room-idle)]")}
          >
            {children}
          </main>
          <Controls />
        </div>
        <FullPlayer />
        <SettingsSheet />
        <AddToPlaylist />
        <Toaster position="top-center" />
      </ReverbSessionProvider>
    </PlaybackProvider>
  );
}
