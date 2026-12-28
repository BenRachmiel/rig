import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ album: string }> }): Promise<Metadata> {
  return { title: decodeURIComponent((await params).album) };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
