import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { resolveSafe } from "@/lib/safe-path";
import { imageType } from "@/lib/image-type";
import { triggerRescan } from "@/lib/server-helpers";
import { embedCover } from "@/lib/tag-file";
import { AUDIO_EXTS } from "@/lib/audio-ext";

const COVER_NAMES = ["cover.jpg", "cover.png", "folder.jpg"];
/** Next truncates larger bodies once a proxy is in front of the route. */
const MAX_COVER_BYTES = 9 * 1024 * 1024;

/** Cover bytes come from library files, so never let a browser run them as a page. */
function imageResponse(data: Uint8Array<ArrayBuffer>) {
  const type = imageType(data);
  if (!type) return Response.json({ error: "No cover art" }, { status: 404 });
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

export async function GET(request: NextRequest) {
  const dir = request.nextUrl.searchParams.get("dir");
  const file = request.nextUrl.searchParams.get("file");

  // Filesystem cover from directory
  if (dir) {
    const resolved = resolveSafe(dir);
    if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

    const cover = await findCoverFile(resolved);
    if (cover) {
      // Revalidated every time, so a replaced cover shows at once
      const { mtimeMs, size } = await fs.stat(/*turbopackIgnore: true*/ cover);
      const etag = `"${mtimeMs}-${size}"`;
      const caching = { "cache-control": "private, no-cache", etag };
      if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: caching });
      const res = imageResponse(await fs.readFile(/*turbopackIgnore: true*/ cover));
      for (const [name, value] of Object.entries(caching)) res.headers.set(name, value);
      return res;
    }
    return Response.json({ error: "No cover art" }, { status: 404 });
  }

  // Embedded cover from file
  if (!file) return Response.json({ error: "file or dir param required" }, { status: 400 });

  const resolved = resolveSafe(file);
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

  try {
    const mm = await import("music-metadata");
    const metadata = await mm.parseFile(resolved);
    const picture = metadata.common.picture?.[0];

    if (!picture) {
      return Response.json({ error: "No cover art" }, { status: 404 });
    }

    return imageResponse(new Uint8Array(picture.data));
  } catch {
    return Response.json({ error: "Failed to read cover" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const dir = formData.get("dir") as string;
  const image = formData.get("image") as File;

  if (!dir || !image) {
    return Response.json({ error: "dir and image required" }, { status: 400 });
  }

  const resolved = resolveSafe(dir);
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

  try {
    if (image.size > MAX_COVER_BYTES) return Response.json({ error: "Image too large" }, { status: 413 });
    const buffer = Buffer.from(await image.arrayBuffer());
    const type = imageType(buffer);
    if (!type) return Response.json({ error: "Not a JPEG, PNG or WebP image" }, { status: 400 });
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

    // Trigger Preamp rescan
    triggerRescan();

    return Response.json({ ok: true, unchanged });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Failed" },
      { status: 500 },
    );
  }
}

