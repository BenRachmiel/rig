import { ChartColumn, Compass, Headphones, Home, KeyRound, Library, ShieldCheck, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useIsAdmin } from "@/hooks/use-me";

export interface Place {
  href: string;
  label: string;
  icon: LucideIcon;
  /** The page that is on is in it. */
  here: boolean;
}

/** Where the menu leads: the places of every day, and the rest. */
export function usePlaces(): { main: Place[]; rest: Place[] } {
  const pathname = usePathname();
  const admin = useIsAdmin();
  const place = (href: string, label: string, icon: LucideIcon): Place => ({
    href, label, icon, here: href === "/" ? pathname === "/" : pathname.startsWith(href),
  });
  return {
    main: [
      place("/", "Home", Home),
      place("/library", "Library", Library),
      place("/reverb", "Reverb", Headphones),
      place("/stats", "Stats", ChartColumn),
    ],
    rest: [
      ...(admin ? [place("/discover", "Discover", Compass)] : []),
      // Admins have their keys on the admin page, with everyone's
      admin ? place("/admin", "Admin", ShieldCheck) : place("/credentials", "Keys", KeyRound),
    ],
  };
}
