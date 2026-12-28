"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AudioLines, Compass, Ellipsis, Home, Library, Headphones, KeyRound, Settings, Users } from "lucide-react";
import { motion } from "motion/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useIsAdmin } from "@/hooks/use-me";
import { useNavStore } from "@/stores/nav-store";

const home = { href: "/", label: "Home", icon: Home };
const library = { href: "/library", label: "Library", icon: Library };
const reverb = { href: "/reverb", label: "Reverb", icon: Headphones };
const discover = { href: "/discover", label: "Discover", icon: Compass };
const listening = { href: "/listening", label: "Listening", icon: AudioLines };

const PHONE_ITEM = "flex flex-col items-center justify-center gap-0.5 min-w-14 h-12 rounded-md text-xs transition-colors";

export function Sidebar() {
  const pathname = usePathname();
  const admin = useIsAdmin();
  const isMobile = useMediaQuery(PHONE_QUERY);
  const openSettings = useNavStore((s) => s.openSettings);
  // For admins the keys page is also where accounts are
  const accounts = { href: "/credentials", label: admin ? "Users" : "Keys", icon: admin ? Users : KeyRound };
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const tone = (on: boolean) => (on ? "text-foreground" : "text-muted-foreground");

  if (isMobile) {
    const more = [...(admin ? [discover] : []), accounts];
    return (
      <nav className="fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-border bg-background flex items-center justify-around px-2">
        {[home, library, reverb, listening].map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={cn(PHONE_ITEM, tone(active(href)))}>
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(PHONE_ITEM, tone(more.some((i) => active(i.href))))}>
            <Ellipsis className="size-5" />
            More
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="w-44">
            {more.map(({ href, label, icon: Icon }) => (
              <DropdownMenuItem key={href} className="min-h-11 px-3" render={<Link href={href} />}>
                <Icon />
                {label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem className="min-h-11 px-3" onClick={openSettings}>
              <Settings />
              Settings
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    );
  }

  const item = "relative h-9 rounded-md flex items-center gap-3 px-3 text-sm transition-colors hover:text-foreground";
  return (
    <aside className="w-44 border-r border-border flex flex-col py-4 px-3 gap-1 shrink-0 overflow-y-auto">
      <Link href="/" className="px-3 mb-4 text-lg font-bold tracking-tight">
        rig
      </Link>
      {[home, library, reverb, ...(admin ? [discover] : []), listening, accounts].map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={cn(item, tone(active(href)))}>
          {active(href) && (
            <motion.span
              layoutId="nav-pill"
              className="absolute inset-0 rounded-md bg-accent"
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
            />
          )}
          <Icon className="relative size-4" />
          <span className="relative">{label}</span>
        </Link>
      ))}
      <button onClick={openSettings} className={cn(item, "mt-auto text-muted-foreground")}>
        <Settings className="size-4" />
        Settings
      </button>
    </aside>
  );
}
