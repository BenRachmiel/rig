/** Rewriting the ID3 tag of a file in the library. Server only. */
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, open, rename, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { dirname, join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { editTag, setCover, setLyrics, tagLength, toV23, HEADER_SIZE, type TagChanges } from "@/lib/id3";
import { parseLrc } from "@/lib/lyrics";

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

// On globalThis, because the tags, lyrics and cover routes may each have their own copy of this module.
const g = globalThis as typeof globalThis & { __tagWrites?: Map<string, Promise<void>> };
const lastWrite = (g.__tagWrites ??= new Map());

/**
 * Replaces the file's tag with what `edit` makes of it, leaving the audio as it is. Edits to one file
 * take turns: each reads the whole file and replaces it, so two at once would undo or damage each other.
 */
async function rewriteTag(filePath: string, edit: (oldTag: Buffer) => Promise<Buffer>) {
  const rewrite = () => rewriteNow(filePath, edit);
  const turn = (lastWrite.get(filePath) ?? Promise.resolve()).then(rewrite, rewrite);
  lastWrite.set(filePath, turn);
  try {
    await turn;
  } finally {
    if (lastWrite.get(filePath) === turn) lastWrite.delete(filePath);
  }
}

async function rewriteNow(filePath: string, edit: (oldTag: Buffer) => Promise<Buffer>) {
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
    }, createWriteStream(tmpPath, { flush: true }));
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

/** `text` is LRC, or plain words. */
export const writeLyrics = (filePath: string, text: string) =>
  rewriteTag(filePath, async (oldTag) => {
    const tag = oldTag.length ? oldTag : editTag(oldTag, await untaggedMetadata(filePath));
    return setLyrics(tag, text, parseLrc(text));
  });

const ID3V1_SIZE = 128;

/** Where the audio stops: the end of the file, or the ID3v1 tag there. */
async function audioEnd(filePath: string): Promise<number> {
  const fh = await open(filePath, "r");
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - ID3V1_SIZE);
    const { buffer } = await fh.read(Buffer.alloc(3), 0, 3, start);
    return size >= ID3V1_SIZE && buffer.toString("latin1") === "TAG" ? start : size;
  } finally {
    await fh.close();
  }
}

async function audioOf(filePath: string, tagLength: number) {
  return createReadStream(filePath, { start: tagLength, end: (await audioEnd(filePath)) - 1 });
}

async function audioHash(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(await audioOf(filePath, (await readTag(filePath)).length), hash);
  return hash.digest("hex");
}

/**
 * Copies a track with a new ID3v2.3 tag and reads the copy back: the audio must be identical.
 * An ID3v1 tag is left behind, because it would contradict the new one. The source is only read. `dest` must not exist. Lyrics may be plain text or LRC; null keeps the old ones.
 */
export async function copyTagged(
  source: string,
  dest: string,
  changes: TagChanges,
  cover: { image: Buffer; mime: string } | null,
  lyrics: string | null = null,
): Promise<void> {
  const oldTag = await readTag(source);
  let tag = editTag(toV23(oldTag), changes);
  if (lyrics) tag = setLyrics(tag, lyrics, parseLrc(lyrics));
  if (cover) tag = setCover(tag, cover.image, cover.mime);
  const rs = await audioOf(source, oldTag.length);
  await pipeline(async function* () {
    yield tag;
    yield* rs;
  }, createWriteStream(dest, { flags: "wx", flush: true }));
  if ((await audioHash(source)) !== (await audioHash(dest))) throw new Error(`The copy of ${source} does not match`);
}

export const embedCover = (filePath: string, image: Buffer, mime: string) =>
  rewriteTag(filePath, async (oldTag) => {
    const tag = oldTag.length ? oldTag : editTag(oldTag, await untaggedMetadata(filePath));
    return setCover(tag, image, mime);
  });
