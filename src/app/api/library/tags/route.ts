import { NextRequest } from "next/server";
import { resolveSafe } from "@/lib/safe-path";
import { triggerRescan } from "@/lib/server-helpers";
import { editTag, tagLength, HEADER_SIZE, type TagChanges } from "@/lib/id3";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, open, rename, unlink, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { dirname, extname, join } from "node:path";
import { randomBytes } from "node:crypto";

/** Larger than any real tag with artwork; the size is whatever the file claims. */
const MAX_TAG_BYTES = 32 * 1024 * 1024;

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

/** The file's ID3v2 tag, or an empty buffer if it has none. */
async function readTag(filePath: string): Promise<Buffer> {
  const fh = await open(filePath, "r");
  try {
    const header = Buffer.alloc(HEADER_SIZE);
    const { bytesRead } = await fh.read(header, 0, HEADER_SIZE, 0);
    const length = tagLength(header.subarray(0, bytesRead));
    if (length > MAX_TAG_BYTES) throw new Error("ID3v2 tag is implausibly large");
    const tag = Buffer.alloc(length);
    if ((await fh.read(tag, 0, tag.length, 0)).bytesRead < tag.length) {
      throw new Error("Truncated ID3v2 tag");
    }
    return tag;
  } finally {
    await fh.close();
  }
}

/** What a file without an ID3v2 tag already says (e.g. ID3v1), so a new tag keeps it. */
async function untaggedMetadata(filePath: string): Promise<TagChanges> {
  const mm = await import("music-metadata");
  const { common } = await mm.parseFile(filePath);
  return {
    title: common.title,
    artist: common.artist,
    album: common.album,
    albumArtist: common.albumartist,
    genre: common.genre?.[0],
    year: common.year,
    track: common.track?.no ?? undefined,
    disc: common.disk?.no ?? undefined,
  };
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

  let tmpPath: string | null = null;
  try {
    const oldTag = await readTag(resolved);
    const changes = oldTag.length ? tags : { ...(await untaggedMetadata(resolved)), ...tags };
    const tagBuffer = editTag(oldTag, changes);

    // Stream: new tags + audio data → temp file, then atomic rename
    // Temp file must be on the same filesystem as the target for rename() to work
    tmpPath = join(dirname(resolved), `.rig-tag-${randomBytes(8).toString("hex")}.tmp`);
    const fileStat = await stat(resolved);

    // One pipeline, so a write error at any point is caught here
    const rs = createReadStream(resolved, { start: oldTag.length });
    await pipeline(async function* () {
      yield tagBuffer;
      yield* rs;
    }, createWriteStream(tmpPath));

    // Preserve original file permissions
    await chmod(tmpPath, fileStat.mode & 0o7777);

    // Atomic rename
    await rename(tmpPath, resolved);
    tmpPath = null; // prevent cleanup

    // Trigger Preamp rescan
    triggerRescan();

    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Failed to write tags" },
      { status: 500 }
    );
  } finally {
    // Clean up temp file on failure
    if (tmpPath) {
      await unlink(tmpPath).catch(() => {});
    }
  }
}
