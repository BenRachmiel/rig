"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, Compass, Ellipsis, Home, Library, Headphones, KeyRound, PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Mark } from "@/components/layout/mark";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useIsAdmin } from "@/hooks/use-me";
import { MENU_SLIDE, useNavStore } from "@/stores/nav-store";
import { useSettingsStore } from "@/stores/settings-store";

const home = { href: "/", label: "Home", icon: Home };
const library = { href: "/library", label: "Library", icon: Library };
const reverb = { href: "/reverb", label: "Reverb", icon: Headphones };
const discover = { href: "/discover", label: "Discover", icon: Compass };
const stats = { href: "/stats", label: "Stats", icon: ChartColumn };

const PHONE_ITEM = "flex flex-col items-center justify-center gap-0.5 min-w-14 h-12 rounded-md text-xs transition-colors";

export function Sidebar() {
  const pathname = usePathname();
  const admin = useIsAdmin();
  const isMobile = useMediaQuery(PHONE_QUERY);
  const openSettings = useNavStore((s) => s.openSettings);
  const menuHidden = useNavStore((s) => s.menuHidden);
  const hideMenu = useNavStore((s) => s.hideMenu);
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const set = useSettingsStore((s) => s.set);
  // Admins have their keys on the admin page, with everyone's
  const accounts = admin ? { href: "/admin", label: "Admin", icon: ShieldCheck } : { href: "/credentials", label: "Keys", icon: KeyRound };
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const tone = (on: boolean) => (on ? "text-foreground" : "text-muted-foreground");

  if (isMobile) {
    const more = [...(admin ? [discover] : []), accounts];
    return (
      <nav
        onFocus={() => hideMenu(false)}
        className={cn("fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-border bg-background flex items-center justify-around px-2", MENU_SLIDE, menuHidden && "translate-y-full")}
      >
        {[home, library, reverb, stats].map(({ href, label, icon: Icon }) => (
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

  const item = cn(
    "relative h-9 shrink-0 rounded-md flex items-center gap-3 px-3 text-sm transition-colors hover:text-foreground",
    collapsed && "justify-center px-0",
  );
  // Still read out, and shown on hover, when only the icon is drawn
  const text = cn("relative", collapsed && "sr-only");
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  const toggle = collapsed ? "Expand" : "Collapse";
  return (
    <aside className={cn("border-r border-border flex flex-col py-4 gap-1 shrink-0 overflow-y-auto", collapsed ? "w-14 px-2" : "w-44 px-3")}>
      <Link href="/" className={cn("mb-4 flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight", collapsed ? "justify-center" : "px-2")}>
        <Mark className="size-7" />
        <span className={cn(collapsed && "sr-only")}>rig</span>
      </Link>
      {[home, library, reverb, ...(admin ? [discover] : []), stats, accounts].map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} title={collapsed ? label : undefined} className={cn(item, tone(active(href)))}>
          {active(href) && (
            <motion.span
              layoutId="nav-pill"
              className="pointer-events-none absolute inset-0 rounded-md bg-accent"
              transition={{ type: "spring", stiffness: 500, damping: 38 }}
            />
          )}
          <Icon className="relative size-4" />
          <span className={text}>{label}</span>
        </Link>
      ))}
      <button
        onClick={() => set("sidebarCollapsed", !collapsed)}
        title={collapsed ? toggle : undefined}
        className={cn(item, "mt-auto text-muted-foreground")}
      >
        <Toggle className="size-4" />
        <span className={text}>{toggle}</span>
      </button>
      <button onClick={openSettings} title={collapsed ? "Settings" : undefined} className={cn(item, "text-muted-foreground")}>
        <Settings className="size-4" />
        <span className={text}>Settings</span>
      </button>
    </aside>
  );
}
