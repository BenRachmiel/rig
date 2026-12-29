"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { usePlaces } from "@/components/controls/places";
import { Mark } from "@/components/layout/mark";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useNavStore } from "@/stores/nav-store";
import { useSettingsStore } from "@/stores/settings-store";

export function Sidebar() {
  const { main, rest } = usePlaces();
  const phone = useMediaQuery(PHONE_QUERY);
  const openSettings = useNavStore((s) => s.openSettings);
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const set = useSettingsStore((s) => s.set);
  const tone = (on: boolean) => (on ? "text-foreground" : "text-muted-foreground");

  if (phone) return null;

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
      {[...main, ...rest].map(({ href, label, icon: Icon, here }) => (
        <Link key={href} href={href} title={collapsed ? label : undefined} className={cn(item, tone(here))}>
          {here && (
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
