/** A picture of a public page, from its own stored row. Anyone may ask. */
import { db } from "@/lib/db";
import { readImage } from "@/lib/public-stats";

export async function GET(_: Request, { params }: { params: Promise<{ token: string; name: string }> }) {
  const { token, name } = await params;
  const image = readImage(db(), token, name);
  if (!image) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "content-type": image.type,
      // Briefly, so that turning a page off soon takes its pictures out of browsers too
      "cache-control": "private, max-age=3600",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-robots-tag": "noindex",
    },
  });
}
