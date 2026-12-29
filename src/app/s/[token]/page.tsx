/** Public listening stats. Anyone may ask: reads the stored snapshot and nothing about who is asking. */
import { cache } from "react";
import { notFound } from "next/navigation";
import { PublicView } from "@/components/listening/public-view";
import { db } from "@/lib/db";
import { LISTENING_RANGES } from "@/lib/listening-api";
import { coverPath } from "@/lib/public-path";
import { readPublic } from "@/lib/public-stats";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ range?: string | string[] }>;
}

const stored = cache((token: string) => readPublic(db(), token));

export async function generateMetadata({ params }: Props) {
  const page = stored((await params).token);
  return { title: { absolute: page ? `${page.name} · Listening` : "Not found" } };
}

export default async function PublicPage({ params, searchParams }: Props) {
  const { token } = await params;
  const page = stored(token);
  if (!page) notFound();
  const { range } = await searchParams;
  const covers = Object.fromEntries(
    Object.entries(page.snapshot.covers).map(([key, name]) => [key, coverPath(token, name)]),
  );
  return <PublicView {...page} snapshot={{ ...page.snapshot, covers }} initialRange={LISTENING_RANGES.find((r) => r.value === range)?.value} />;
}
