import { TITLE_TEMPLATE } from "@/lib/title";
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ artist: string }> }): Promise<Metadata> {
  const artist = decodeURIComponent((await params).artist);
  return { title: { default: artist, template: TITLE_TEMPLATE } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
