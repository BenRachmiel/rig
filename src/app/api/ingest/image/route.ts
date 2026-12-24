import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import { imagePath } from "@/lib/ingest/service";
import { imageType } from "@/lib/image-type";

/** A picture from the inbox. IDs are only good until the next scan, so nothing is cached. */
export async function GET(request: NextRequest) {
  const file = imagePath(request.nextUrl.searchParams.get("id") ?? "");
  if (!file) return Response.json({ error: "No such image" }, { status: 404 });
  const data = await fs.readFile(/*turbopackIgnore: true*/ file);
  const type = imageType(data);
  if (!type) return Response.json({ error: "Not an image" }, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": type,
      "cache-control": "no-store",
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
