import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { libraryPath } from "@/lib/library-path";
import { imageType, MAX_COVER_BYTES } from "@/lib/image-type";
import { triggerRescan } from "@/lib/server-helpers";
import { embedCover } from "@/lib/tag-file";
import { AUDIO_EXTS } from "@/lib/audio-ext";
import { INGEST_DIR } from "@/lib/env";

const COVER_NAMES = ["cover.jpg", "cover.png", "folder.jpg"];

const noCover = () => new ApiError("No cover art", 404);

/** Cover bytes come from library files, so never let a browser run them as a page. */
function imageResponse(data: Uint8Array<ArrayBuffer>) {
  const type = imageType(data);
  if (!type) throw noCover();
  return new Response(data, {
    headers: {
      "content-type": type,
      "cache-control": "private, max-age=3600",
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}

async function findCoverFile(dir: string): Promise<string | null> {
  for (const name of COVER_NAMES) {
    const full = path.join(/*turbopackIgnore: true*/ dir, name);
    try {
      await fs.access(full);
      return full;
    } catch {
      // not found, try next
    }
  }
  return null;
}

export const GET = route(async (request: NextRequest) => {
  const dir = request.nextUrl.searchParams.get("dir");
  const file = request.nextUrl.searchParams.get("file");

  // Filesystem cover from directory
  if (dir) {
    const cover = await findCoverFile(libraryPath(dir));
    if (!cover) throw noCover();
    // Revalidated every time, so a replaced cover shows at once
    const { mtimeMs, size } = await fs.stat(/*turbopackIgnore: true*/ cover);
    const etag = `"${mtimeMs}-${size}"`;
    const caching = { "cache-control": "private, no-cache", etag };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: caching });
    const res = imageResponse(await fs.readFile(/*turbopackIgnore: true*/ cover));
    for (const [name, value] of Object.entries(caching)) res.headers.set(name, value);
    return res;
  }

  // Embedded cover from file
  if (!file) throw badRequest("file or dir param required");
  const resolved = libraryPath(file);
  const mm = await import("music-metadata");
  const picture = (await mm.parseFile(resolved)).common.picture?.[0];
  if (!picture) throw noCover();
  return imageResponse(new Uint8Array(picture.data));
});

export const POST = route(async (request: NextRequest) => {
  const formData = await failAs(400, () => request.formData());
  const dir = formData.get("dir");
  const image = formData.get("image");
  if (typeof dir !== "string" || !dir || !(image instanceof File)) throw badRequest("dir and image required");
  const resolved = libraryPath(dir);
  // The art goes into every track below, so never the library, an artist or the inbox
  const [top, ...below] = path.relative(libraryPath(""), resolved).split(path.sep);
  if (!below.length || top === INGEST_DIR) throw badRequest("Not an album folder");
  if (image.size > MAX_COVER_BYTES) throw new ApiError("Image too large", 413);
  const buffer = Buffer.from(await image.arrayBuffer());
  const type = imageType(buffer);
  if (!type) throw badRequest("Not a JPEG, PNG or WebP image");

  // Renamed into place, so a failed write cannot leave half a cover
  const tmpPath = path.join(resolved, `.rig-cover-${randomBytes(8).toString("hex")}.tmp`);
  try {
    await fs.writeFile(tmpPath, buffer);
    await fs.rename(tmpPath, path.join(resolved, "cover.jpg"));
  } catch (e) {
    await fs.rm(tmpPath, { force: true });
    throw e;
  }

  // Players show the art embedded in a track over the folder's, so replace that too
  const unchanged: string[] = [];
  for (const name of await fs.readdir(resolved, { recursive: true })) {
    const ext = path.extname(name).toLowerCase();
    if (!AUDIO_EXTS.has(ext)) continue;
    if (ext !== ".mp3") {
      unchanged.push(name);
      continue;
    }
    try {
      await embedCover(path.join(/*turbopackIgnore: true*/ resolved, name), buffer, type);
    } catch (e) {
      console.error(`embedding cover in ${name}:`, e);
      unchanged.push(name);
    }
  }

  triggerRescan();
  return Response.json({ ok: true, unchanged });
});
