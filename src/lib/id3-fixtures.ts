/** Hand-built ID3v2 bytes for tests. */
export const AUDIO = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);

/** A v2.3 frame (plain big-endian size). */
export function frame(id: string, data: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.write(id, 0, "latin1");
  header.writeUInt32BE(data.length, 4);
  return Buffer.concat([header, data]);
}

export const textFrame = (id: string, value: string) =>
  frame(id, Buffer.concat([Buffer.from([0]), Buffer.from(value, "latin1")]));

export function tag(major: number, frames: Buffer[]): Buffer {
  const body = Buffer.concat(frames);
  const size = [21, 14, 7, 0].map((shift) => (body.length >> shift) & 0x7f);
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, major, 0, 0, ...size]), body]);
}

/** Frame IDs of a v2.3 tag, in file order. */
export function frameIds(file: Buffer): string[] {
  const end = 10 + file.subarray(6, 10).reduce((n, b) => (n << 7) | b, 0);
  const ids: string[] = [];
  for (let at = 10; at + 10 <= end; at += 10 + file.readUInt32BE(at + 4)) {
    ids.push(file.toString("latin1", at, at + 4));
  }
  return ids;
}
