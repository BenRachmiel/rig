/** Public listening stats. Anyone may ask: reads the stored snapshot and nothing about who is asking. */
import { db } from "@/lib/db";
import { missingPage, publicPage, type Theme } from "@/lib/public-page";
import { readPublic } from "@/lib/public-stats";
import { PUBLIC_RANGES } from "@/types/public-stats";

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  // Any site may frame it, and nothing in it can run or load
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *",
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
};

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const query = new URL(request.url).searchParams;
  const theme = (["light", "dark"] as const).find((t): t is Theme => t === query.get("theme"));
  const range = PUBLIC_RANGES.find((r) => r.value === query.get("range"))?.value ?? "30d";
  const page = readPublic(db(), (await params).token);
  return page
    ? new Response(publicPage(page, range, theme), { headers: HEADERS })
    : new Response(missingPage(theme), { status: 404, headers: HEADERS });
}
