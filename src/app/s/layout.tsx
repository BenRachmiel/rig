import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false },
  referrer: "no-referrer",
  // Or the browser asks for /favicon.ico, which takes a sign-in
  icons: { icon: "data:," },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <main className="page">{children}</main>;
}
