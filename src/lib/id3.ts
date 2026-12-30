/**
 * Lossless ID3v2.3/2.4 editing: frames that are not being changed are copied byte
 * for byte. Anything this cannot parse completely throws, so no file gets rewritten
 * from a partial read.
 */

export const HEADER_SIZE = 10;

export type TagChanges = Record<string, string | number | null | undefined>;

const TEXT_FRAMES: Record<string, string> = {
  title: "TIT2",
  artist: "TPE1",
  album: "TALB",
  albumArtist: "TPE2",
  genre: "TCON",
  track: "TRCK",
  disc: "TPOS",
};

// Preamp reads only the first 4 KB of a tag, so what it indexes goes first
const INDEXED = ["TIT2", "TPE1", "TALB", "TCON", "TRCK", "TPOS", "TYER", "TDRC"];

function rank(id: string): number {
  const indexed = INDEXED.indexOf(id);
  if (indexed >= 0) return indexed;
  return INDEXED.length + (id === "APIC" ? 2 : id.startsWith("T") ? 0 : 1);
}

const readSyncsafe = (b: Buffer) => b.reduce((n, byte) => (n << 7) | (byte & 0x7f), 0);
export const syncsafe = (n: number) => Buffer.from([21, 14, 7, 0].map((s) => (n >> s) & 0x7f));

/** Total length of the tag starting with this header, or 0 if there is none. */
export function tagLength(header: Buffer): number {
  if (header.length < HEADER_SIZE || header.toString("latin1", 0, 3) !== "ID3") return 0;
  const [major, , flags] = header.subarray(3, 6);
  // flags: unsynchronisation, extended header, footer
  if ((major !== 3 && major !== 4) || flags & 0xd0) {
    throw new Error(`Unsupported ID3v2.${major} tag (flags ${flags})`);
  }
  return HEADER_SIZE + readSyncsafe(header.subarray(6, HEADER_SIZE));
}

interface Frame {
  id: string;
  bytes: Buffer;
  legacy?: boolean;
}

/**
 * Some versions of iTunes wrote v2.3 tags with v2.2 names and a NUL. The rest of each frame is v2.3,
 * so only the name needs replacing. Pictures (PIC) are laid out differently and are not listed.
 */
const V22_IDS: Record<string, string> = {
  TT1: "TIT1", TT2: "TIT2", TT3: "TIT3", TP1: "TPE1", TP2: "TPE2", TP3: "TPE3", TCM: "TCOM", TAL: "TALB",
  TRK: "TRCK", TPA: "TPOS", TYE: "TYER", TCO: "TCON", TEN: "TENC", TSS: "TSSE", TBP: "TBPM", TLE: "TLEN",
  TCP: "TCMP", TPB: "TPUB", TXT: "TEXT", TXX: "TXXX", COM: "COMM", ULT: "USLT",
};

function parseFrames(tag: Buffer, major: number): Frame[] {
  const frames: Frame[] = [];
  let at = HEADER_SIZE;
  while (at + HEADER_SIZE <= tag.length && tag[at] !== 0) {
    let id = tag.toString("latin1", at, at + 4);
    const sizeBytes = tag.subarray(at + 4, at + 8);
    const size = major === 4 ? readSyncsafe(sizeBytes) : sizeBytes.readUInt32BE();
    const end = at + HEADER_SIZE + size;
    const legacy = major === 3 && /^[A-Z0-9]{3}\0$/.test(id);
    if ((!legacy && !/^[A-Z0-9]{4}$/.test(id)) || end > tag.length) throw new Error("Corrupt ID3v2 tag");
    let bytes = tag.subarray(at, end);
    if (legacy) {
      const name = id.slice(0, 3);
      id = V22_IDS[name];
      if (!id) throw new Error(`Unsupported ID3v2.2 frame ${name}`);
      bytes = Buffer.concat([Buffer.from(id), bytes.subarray(4)]);
    }
    frames.push({ id, bytes, legacy });
    at = end;
  }
  // Where a tagger added the proper text frame later, that is the current one
  const proper = new Set(frames.filter((f) => !f.legacy).map((f) => f.id));
  return frames.filter((f) => !(f.legacy && f.id.startsWith("T") && f.id !== "TXXX" && proper.has(f.id)));
}

function textFrame(id: string, value: string, major: number): Frame {
  // v2.4 allows UTF-8; v2.3 needs UTF-16 with a byte order mark
  const data =
    major === 4
      ? Buffer.concat([Buffer.from([3]), Buffer.from(value, "utf8")])
      : Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(value, "utf16le")]);
  return makeFrame(id, data, major);
}

function frameText({ bytes }: Frame): string {
  const [encoding] = bytes.subarray(HEADER_SIZE);
  const data = bytes.subarray(HEADER_SIZE + 1);
  const label = ["latin1", "utf-16", "utf-16be", "utf-8"][encoding] ?? "latin1";
  return new TextDecoder(label).decode(data).replace(/\0+$/, "");
}

const PICTURE_FRAME = "APIC";
/** APIC picture types that stand for the cover: "front cover" and "other". */
const COVER_TYPES = [3, 0];

/** The picture type follows the encoding byte, the MIME type and its terminator. */
function pictureType({ bytes }: Frame): number {
  return bytes[bytes.indexOf(0, HEADER_SIZE + 1) + 1];
}

function makeFrame(id: string, data: Buffer, major: number): Frame {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const header = [Buffer.from(id), major === 4 ? syncsafe(data.length) : size, Buffer.alloc(2)];
  return { id, bytes: Buffer.concat([...header, data]) };
}

function buildTag(frames: Frame[], major: number): Buffer {
  const body = Buffer.concat(frames.sort((a, b) => rank(a.id) - rank(b.id)).map((f) => f.bytes));
  const header = [Buffer.from("ID3"), Buffer.from([major, 0, 0]), syncsafe(body.length)];
  return Buffer.concat([...header, body]);
}

/** Frames v2.3 does not have; the date comes back as TYER when the year is set. */
const V24_ONLY = new Set([
  "TDRC", "TDRL", "TDOR", "TDEN", "TDTG", "TIPL", "TMCL", "TMOO", "TPRO", "TSST", "ASPI", "EQU2", "RVA2", "SEEK", "SIGN",
]);

/** The same tag as ID3v2.3. Text frames are re-encoded; other frames keep their contents. */
export function toV23(tag: Buffer): Buffer {
  if (!tag.length || tag[3] === 3) return tag;
  const frames = parseFrames(tag, tag[3])
    .filter((f) => !V24_ONLY.has(f.id))
    .map((f) => {
      // Set for compression, encryption or a length prefix, which a copied body would not survive
      if (f.bytes[9]) throw new Error("Unsupported flags on frame " + f.id);
      if (f.id.startsWith("T") && f.id !== "TXXX") return textFrame(f.id, frameText(f).replaceAll("\0", "; "), 3);
      return makeFrame(f.id, f.bytes.subarray(HEADER_SIZE), 3);
    });
  return buildTag(frames, 3);
}

const LYRICS_FRAMES = ["SYLT", "USLT"];

/** Replaces the lyrics. With `lines` they are synced too, and `text` is the same in LRC. */
export function setLyrics(tag: Buffer, text: string, lines: { start: number; value: string }[]): Buffer {
  const major = tag.length ? tag[3] : 3;
  const kept = tag.length ? parseFrames(tag, major).filter((f) => !LYRICS_FRAMES.includes(f.id)) : [];
  const utf16 = (s: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, "utf16le")]);
  const end = Buffer.alloc(2);
  const opening = [Buffer.from([1]), Buffer.from("eng")];
  const frames = [makeFrame("USLT", Buffer.concat([...opening, utf16(""), end, utf16(text)]), major)];
  if (lines.length) {
    const timed = lines.flatMap(({ start, value }) => {
      const time = Buffer.alloc(4);
      time.writeUInt32BE(start);
      return [utf16(value), end, time];
    });
    // 2: times in milliseconds, 1: lyrics
    frames.unshift(makeFrame("SYLT", Buffer.concat([...opening, Buffer.from([2, 1]), utf16(""), end, ...timed]), major));
  }
  return buildTag([...kept, ...frames], major);
}

/** Make `image` the tag's cover, keeping any other pictures (back, booklet) after it. */
export function setCover(tag: Buffer, image: Buffer, mime: string): Buffer {
  const major = tag.length ? tag[3] : 3;
  const frames = tag.length ? parseFrames(tag, major) : [];
  // encoding 0 (Latin-1), MIME, type 3 (front cover), empty description
  const data = Buffer.concat([Buffer.from([0]), Buffer.from(`${mime}\0`), Buffer.from([3, 0]), image]);
  const kept = frames.filter((f) => f.id !== PICTURE_FRAME || !COVER_TYPES.includes(pictureType(f)));
  return buildTag([makeFrame(PICTURE_FRAME, data, major), ...kept], major);
}

/**
 * Apply changes to a tag (empty buffer for none). `undefined` leaves a field alone;
 * `null` or "" removes it.
 */
export function editTag(tag: Buffer, changes: TagChanges): Buffer {
  const major = tag.length ? tag[3] : 3;
  let frames = tag.length ? parseFrames(tag, major) : [];

  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    const id = field === "year" ? (major === 4 ? "TDRC" : "TYER") : TEXT_FRAMES[field];
    if (!id) continue;
    const replaced = field === "year" ? ["TDRC", "TYER"] : [id];
    const old = frames.find((f) => f.id === id);
    frames = frames.filter((f) => !replaced.includes(f.id));
    let text = value === null ? "" : String(value);
    // "3/12": a new track or disc number keeps the existing total
    if ((field === "track" || field === "disc") && text && !text.includes("/") && old) {
      const total = frameText(old).split("/")[1];
      if (total) text = `${text}/${total}`;
    }
    if (text) frames.push(textFrame(id, text, major));
  }

  return buildTag(frames, major);
}
