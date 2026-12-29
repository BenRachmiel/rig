"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { NetBar } from "@/components/layout/net-bar";
import { Sidebar } from "@/components/layout/sidebar";
import { AccountNotice } from "@/components/layout/account-notice";
import { useMe } from "@/hooks/use-me";
import { useMenuHiding } from "@/hooks/use-menu-hiding";
import { useScrollBack } from "@/hooks/use-scroll-back";
import { Toaster } from "@/components/ui/sonner";
import { PlaybackProvider } from "@/contexts/playback-context";
import { ReverbSessionProvider } from "@/contexts/reverb-session-context";
import { AddToPlaylist } from "@/components/playlists/add-to-playlist";
import { PlayerBar } from "@/components/playback/player-bar";
import { SettingsSheet } from "@/components/layout/settings-sheet";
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
  const me = useMe();
  if (me && me.status !== "active") return <AccountNotice me={me} />;

  return (
    <PlaybackProvider>
      <ReverbSessionProvider>
        <NetBar />
        {/* On a phone it reaches under the bottom menu, and is there to see when that slides away */}
        <div className="isolate flex flex-1 min-h-0 max-[861px]:-mb-14">
          <Sidebar />
          <main ref={main} className="flex-1 min-w-0 overflow-auto max-[861px]:pb-14">{children}</main>
        </div>
        <PlayerBar />
        <SettingsSheet />
        <AddToPlaylist />
        <Toaster position="top-center" />
      </ReverbSessionProvider>
    </PlaybackProvider>
  );
}
