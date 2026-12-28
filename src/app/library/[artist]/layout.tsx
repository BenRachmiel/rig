import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ artist: string }> }): Promise<Metadata> {
  const artist = decodeURIComponent((await params).artist);
  return { title: { default: artist, template: "%s · Rig" } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
