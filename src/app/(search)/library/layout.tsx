import { TITLE_TEMPLATE } from "@/lib/title";
import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Library", template: TITLE_TEMPLATE } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
