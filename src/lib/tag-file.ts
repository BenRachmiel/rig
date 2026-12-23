/** Rewriting the ID3 tag of a file in the library. Server only. */
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, open, rename, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { editTag, setCover, tagLength, HEADER_SIZE, type TagChanges } from "@/lib/id3";

/** Larger than any real tag with artwork; the size is whatever the file claims. */
const MAX_TAG_BYTES = 32 * 1024 * 1024;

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

/** Replaces the file's tag with what `edit` makes of it, leaving the audio as it is. */
async function rewriteTag(filePath: string, edit: (oldTag: Buffer) => Promise<Buffer>) {
  const oldTag = await readTag(filePath);
  const tagBuffer = await edit(oldTag);

  // Temp file must be on the same filesystem as the target for rename() to work
  const tmpPath = join(dirname(filePath), `.rig-tag-${randomBytes(8).toString("hex")}.tmp`);
  const fileStat = await stat(filePath);
  try {
    // One pipeline, so a write error at any point is caught here
    const rs = createReadStream(filePath, { start: oldTag.length });
    await pipeline(async function* () {
      yield tagBuffer;
      yield* rs;
    }, createWriteStream(tmpPath));
    await chmod(tmpPath, fileStat.mode & 0o7777);
    await rename(tmpPath, filePath);
  } catch (e) {
    await rm(tmpPath, { force: true });
    throw e;
  }
}

export const writeTags = (filePath: string, changes: TagChanges) =>
  rewriteTag(filePath, async (oldTag) =>
    editTag(oldTag, oldTag.length ? changes : { ...(await untaggedMetadata(filePath)), ...changes }),
  );

export const embedCover = (filePath: string, image: Buffer, mime: string) =>
  rewriteTag(filePath, async (oldTag) => {
    const tag = oldTag.length ? oldTag : editTag(oldTag, await untaggedMetadata(filePath));
    return setCover(tag, image, mime);
  });
