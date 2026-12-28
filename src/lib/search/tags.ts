/** Reading the tags of a file for the index, without fetching the artwork over the network. */
import { open, type FileHandle } from "node:fs/promises";
import { HEADER_SIZE, syncsafe, tagLength } from "@/lib/id3";

const PICTURE_FRAME = "APIC";
const FRAME_ID = /^[A-Z0-9]{4}$/;

async function bytes(file: FileHandle, position: number, length: number): Promise<Buffer | null> {
  const buffer = Buffer.alloc(length);
  return (await file.read(buffer, 0, length, position)).bytesRead === length ? buffer : null;
}

/** An ID3 size in v2.4: seven bits to the byte. */
const sevenBit = (b: Buffer) => b.reduce((n, byte) => n * 128 + byte, 0);

/**
 * The file's ID3v2.3 or 2.4 tag with its pictures left out, skipped over unread. Null for anything
 * else or anything odd, which is for the full reader.
 */
export async function tagWithoutPictures(filePath: string): Promise<Buffer | null> {
  const file = await open(filePath, "r");
  try {
    const header = await bytes(file, 0, HEADER_SIZE);
    const major = header?.[3];
    // Any flag (unsynchronised, extended header, footer) changes the layout
    if (!header || header.toString("latin1", 0, 3) !== "ID3" || (major !== 3 && major !== 4) || header[5]) return null;

    const end = tagLength(header);
    const frames: Buffer[] = [];
    for (let at = HEADER_SIZE; at + HEADER_SIZE <= end; ) {
      const frame = await bytes(file, at, HEADER_SIZE);
      if (!frame) return null;
      if (!frame[0]) break; // padding
      const id = frame.toString("latin1", 0, 4);
      const length = major === 4 ? sevenBit(frame.subarray(4, 8)) : frame.readUInt32BE(4);
      if (!FRAME_ID.test(id) || at + HEADER_SIZE + length > end) return null;
      if (id !== PICTURE_FRAME) {
        const body = await bytes(file, at + HEADER_SIZE, length);
        if (!body) return null;
        frames.push(frame, body);
      }
      at += HEADER_SIZE + length;
    }
    const body = Buffer.concat(frames);
    return Buffer.concat([Buffer.from("ID3"), Buffer.from([major, 0, 0]), syncsafe(body.length), body]);
  } finally {
    await file.close();
  }
}
