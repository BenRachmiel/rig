"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AudioLines, Compass, Home, Library, Headphones, KeyRound, Menu, Settings, Users } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useIsAdmin } from "@/hooks/use-me";
import { useNavStore } from "@/stores/nav-store";

const allNav = [
  { href: "/", label: "Home", icon: Home },
  { href: "/library", label: "Library", icon: Library },
  { href: "/reverb", label: "Reverb", icon: Headphones },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/listening", label: "Listening", icon: AudioLines },
  { href: "/credentials", label: "Keys", icon: KeyRound },
];

/** For admins the keys page is also where accounts are. */
const adminNav = allNav.map((item) => (item.href === "/credentials" ? { ...item, label: "Users", icon: Users } : item));
const listenerNav = allNav.filter((item) => item.href !== "/discover");

export function Sidebar() {
  const pathname = usePathname();
  const admin = useIsAdmin();
  const nav = admin ? adminNav : listenerNav;
  const isMobile = useMediaQuery("(max-width: 860px)");
  const [localRevealed, setLocalRevealed] = useState(false);
  const externalRevealed = useNavStore((s) => s.mobileNavRevealed);
  const revealed = localRevealed || externalRevealed;
  const hide = () => {
    setLocalRevealed(false);
    useNavStore.getState().hideMobileNav();
  };
  // Reverb is full screen: the bar stays away until asked for. Elsewhere it is always up.
  const isReverb = pathname.startsWith("/reverb");
  const hidden = isReverb && !revealed;

  if (isMobile) {
    return (
      <>
        {hidden && (
          <button
            onClick={() => setLocalRevealed(true)}
            className="fixed top-1 right-1 z-30 size-11 flex items-center justify-center opacity-50"
            aria-label="Show navigation"
          >
            <Menu className="size-4" />
          </button>
        )}
        {/* Tap anywhere else to dismiss. Not when the album drawer opened the bar,
            or this would swallow taps on the drawer's own controls. */}
        {isReverb && localRevealed && (
          <button
            onClick={hide}
            className="fixed inset-0 z-20"
            aria-label="Hide navigation"
          />
        )}
        <nav
          className={cn(
            "fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-border bg-background flex items-center justify-around px-2 transition-transform duration-200",
            hidden && "translate-y-full invisible",
          )}
        >
          {nav.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={hide}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 min-w-[48px] h-11 rounded-md transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground",
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px]">{label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => {
              hide();
              useNavStore.getState().openSettings();
            }}
            className="flex flex-col items-center justify-center gap-0.5 min-w-[48px] h-11 rounded-md transition-colors text-muted-foreground"
          >
            <Settings className="w-4 h-4" />
            <span className="text-[10px]">Settings</span>
          </button>
        </nav>
      </>
    );
  }

  return (
    <aside className="w-14 border-r border-border bg-background flex flex-col items-center py-4 gap-2 shrink-0">
      <Link
        href="/"
        className="text-sm font-bold tracking-tight mb-4 text-foreground"
      >
        R
      </Link>
      {nav.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            title={label}
            className={cn(
              "relative w-9 h-9 rounded-md flex items-center justify-center transition-colors",
              active
                ? "text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-accent",
            )}
          >
            {active && (
              <motion.span
                layoutId="nav-pill"
                className="absolute inset-0 rounded-md bg-primary"
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <Icon className="relative w-4 h-4" />
          </Link>
        );
      })}
      <button
        onClick={() => useNavStore.getState().openSettings()}
        title="Settings"
        className="mt-auto w-9 h-9 rounded-md flex items-center justify-center transition-colors text-muted-foreground hover:text-foreground hover:bg-accent"
      >
        <Settings className="w-4 h-4" />
      </button>
    </aside>
  );
}
