import { ChartColumn, Compass, Headphones, Home, KeyRound, Library, ShieldCheck, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useIsAdmin } from "@/hooks/use-me";

export interface Place {
  href: string;
  label: string;
  /** What is there, in a word or two. */
  hint: string;
  icon: LucideIcon;
  /** The page that is on is in it. */
  here: boolean;
}

/** Where the menu leads: the places of every day, and the rest. */
export function usePlaces(): { main: Place[]; rest: Place[] } {
  const pathname = usePathname();
  const admin = useIsAdmin();
  const place = (href: string, label: string, hint: string, icon: LucideIcon): Place => ({
    href, label, hint, icon, here: href === "/" ? pathname === "/" : pathname.startsWith(href),
  });
  return {
    main: [
      place("/", "Home", "Back to the start", Home),
      place("/library", "Library", "Albums, artists, playlists", Library),
      place("/reverb", "Reverb", "Blind 30 s clips", Headphones),
      place("/stats", "Stats", "What you listen to", ChartColumn),
    ],
    rest: [
      ...(admin ? [place("/discover", "Discover", "Find new music", Compass)] : []),
      // Admins have their keys on the admin page, with everyone's
      admin ? place("/admin", "Admin", "Users, scans, imports", ShieldCheck) : place("/credentials", "Keys", "For other apps", KeyRound),
    ],
  };
}
