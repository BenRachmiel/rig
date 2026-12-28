import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Library", template: "%s · Rig" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
