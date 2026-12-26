import { NextRequest } from "next/server";
import { ApiError, route } from "@/lib/api-error";
import fs from "node:fs/promises";
import { imagePath } from "@/lib/ingest/service";
import { imageType } from "@/lib/image-type";

/** A picture from the inbox. IDs are only good until the next scan, so nothing is cached. */
export const GET = route(async (request: NextRequest) => {
  const file = imagePath(request.nextUrl.searchParams.get("id") ?? "");
  if (!file) throw new ApiError("No such image", 404);
  const data = await fs.readFile(/*turbopackIgnore: true*/ file);
  const type = imageType(data);
  if (!type) throw new ApiError("Not an image", 404);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": type,
      "cache-control": "no-store",
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
    },
  });
});
