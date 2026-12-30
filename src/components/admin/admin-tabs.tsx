"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "People" },
  { href: "/admin/library", label: "Library" },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/background", label: "Background" },
];

export function AdminTabs() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1" aria-label="Admin">
      {TABS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(buttonVariants({ variant: pathname === href ? "secondary" : "ghost", size: "sm" }), "px-3 pointer-coarse:min-h-11")}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
