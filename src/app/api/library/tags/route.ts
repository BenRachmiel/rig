import { NextRequest } from "next/server";
import { resolveSafe } from "@/lib/safe-path";
import { triggerRescan } from "@/lib/server-helpers";
import type { TagChanges } from "@/lib/id3";
import { writeTags } from "@/lib/tag-file";
import { extname } from "node:path";

export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get("file");
  if (!file) return Response.json({ error: "file param required" }, { status: 400 });

  const resolved = resolveSafe(file);
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

  try {
    const mm = await import("music-metadata");
    const metadata = await mm.parseFile(resolved);
    const { common, format } = metadata;

    return Response.json({
      title: common.title ?? null,
      artist: common.artist ?? null,
      album: common.album ?? null,
      albumArtist: common.albumartist ?? null,
      genre: common.genre?.[0] ?? null,
      year: common.year ?? null,
      track: common.track?.no ?? null,
      trackTotal: common.track?.of ?? null,
      disc: common.disk?.no ?? null,
      duration: format.duration ? Math.round(format.duration) : null,
      bitrate: format.bitrate ? Math.round(format.bitrate / 1000) : null,
      hasCover: (common.picture?.length ?? 0) > 0,
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Failed to read tags" },
      { status: 500 }
    );
  }
}

/** Null or "" removes the frame; anything else has to be a year, or the old one is lost for junk. */
function isYearValue(year: unknown): boolean {
  if (year === undefined || year === null || year === "") return true;
  return Number.isInteger(year) && (year as number) > 0 && (year as number) <= 9999;
}

export async function PATCH(request: NextRequest) {
  const body = await request.json();
  const { file, tags } = body as { file: string; tags: TagChanges };

  if (!file || !tags) {
    return Response.json({ error: "file and tags required" }, { status: 400 });
  }

  if (!isYearValue(tags.year)) {
    return Response.json({ error: "year must be a whole number up to 9999" }, { status: 400 });
  }

  const resolved = resolveSafe(file);
  if (!resolved) return Response.json({ error: "Invalid path" }, { status: 400 });

  // Writing ID3 into any other container damages it
  if (extname(resolved).toLowerCase() !== ".mp3") {
    return Response.json({ error: "Only MP3 tags can be edited" }, { status: 415 });
  }

  try {
    await writeTags(resolved, tags);

    // Trigger Preamp rescan
    triggerRescan();

    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Failed to write tags" },
      { status: 500 }
    );
  }
}
