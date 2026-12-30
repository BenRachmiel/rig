import { describe, it, expect } from "vitest";
import { editTag, setLyrics, tagLength, toV23 } from "./id3";
import { parseBuffer } from "music-metadata";
import { AUDIO, tag, textFrame, frame, frameIds } from "./id3-fixtures";

describe("editTag", () => {
  // Short frames encode the same as syncsafe, so the v2.3 fixtures serve for v2.4
  const v4 = tag(4, [textFrame("TDRC", "1997-05-21"), textFrame("TPOS", "1/2")]);

  it("writes UTF-8, TDRC and syncsafe sizes into a v2.4 tag", () => {
    const out = editTag(v4, { title: "é".repeat(100), year: 2001, disc: 2 });
    expect(out[3]).toBe(4);
    expect(tagLength(out)).toBe(out.length);
    expect(out.subarray(14, 18)).toEqual(Buffer.from([0, 0, 1, 0x49])); // 201 bytes
    expect(out.includes(Buffer.from("2001"))).toBe(true);
    expect(out.includes(Buffer.from("1997"))).toBe(false);
    expect(out.includes(Buffer.from("2/2"))).toBe(true);
  });

  it("ignores undefined and unknown fields", () => {
    expect(editTag(v4, { year: undefined, bitrate: 320 })).toHaveLength(v4.length);
  });

  it("rejects a frame that overruns the tag", () => {
    expect(() => editTag(v4.subarray(0, v4.length - 1), {})).toThrow("Corrupt");
  });

  it("rejects unsynchronised tags", () => {
    const flagged = Buffer.from(v4);
    flagged[5] = 0x80;
    expect(() => tagLength(flagged)).toThrow("Unsupported");
  });
});

describe("lyrics frames", () => {
  // Longer than 127 bytes, so a size misread as syncsafe or not would show
  const uslt = frame("USLT", Buffer.from("\0eng\0" + "plain words\n".repeat(40), "latin1"));
  const sylt = frame("SYLT", Buffer.from("\0eng\x02\x01\0sung\0\0\0\x10\0", "latin1"));
  const apic = frame("APIC", Buffer.alloc(8000, 1));
  const original = tag(3, [apic, sylt, textFrame("TIT2", "Old"), uslt]);

  it("survive an edit byte for byte, after the text frames and before artwork", () => {
    const out = editTag(original, { title: "New", genre: "Rock" });
    expect(out.includes(uslt)).toBe(true);
    expect(out.includes(sylt)).toBe(true);
    expect(frameIds(out)).toEqual(["TIT2", "TCON", "SYLT", "USLT", "APIC"]);
  });
});

describe("setLyrics", () => {
  const read = async (t: Buffer) => (await parseBuffer(Buffer.concat([t, AUDIO]), "audio/mpeg")).common.lyrics;

  it("replaces old lyrics with synced and LRC ones, before the artwork", async () => {
    const old = tag(3, [textFrame("TIT2", "T"), frame("USLT", Buffer.from("\0eng\0old")), frame("APIC", Buffer.from("\0image/png\0\x03\0x"))]);
    const out = setLyrics(old, "[00:01.50] Doin’ it", [{ start: 1500, value: "Doin’ it" }]);
    expect(frameIds(out)).toEqual(["TIT2", "SYLT", "USLT", "APIC"]);
    const lyrics = await read(out);
    expect(lyrics?.[0].syncText).toEqual([{ text: "Doin’ it", timestamp: 1500 }]);
    expect(JSON.stringify(lyrics)).not.toContain("old");
  });

  it("writes plain text without times", async () => {
    const out = setLyrics(Buffer.alloc(0), "a\nb", []);
    expect(frameIds(out)).toEqual(["USLT"]);
    expect((await read(out))?.[0].text).toBe("a\nb");
  });
});

describe("toV23", () => {
  it("re-encodes text, drops what v2.3 lacks and keeps other frames", async () => {
    const v4 = editTag(tag(4, [textFrame("TDRC", "1991-07-02"), frame("USLT", Buffer.from("\0engx\0words"))]), {
      title: "Makin’ Noise",
      genre: "Rock\0Pop",
    });
    const out = toV23(v4);
    expect(out[3]).toBe(3);
    expect(frameIds(out)).toEqual(["TIT2", "TCON", "USLT"]);
    const { common } = await parseBuffer(Buffer.concat([editTag(out, { year: 1991 }), AUDIO]), "audio/mpeg");
    expect(common).toMatchObject({ title: "Makin’ Noise", genre: ["Rock; Pop"], year: 1991 });
    expect(common.lyrics?.[0]?.text).toBe("words");
  });

  it("leaves a v2.3 tag and no tag alone", () => {
    const v3 = tag(3, [textFrame("TIT2", "T")]);
    expect(toV23(v3)).toBe(v3);
    expect(toV23(Buffer.alloc(0))).toHaveLength(0);
  });

  it("refuses frames it would garble", () => {
    const flagged = textFrame("TIT2", "T");
    flagged[9] = 1;
    expect(() => toV23(tag(4, [flagged]))).toThrow("TIT2");
  });
});

describe("v2.2 frame IDs in a v2.3 tag", () => {
  // Some versions of iTunes wrote these: the v2.3 layout, with the three-letter name and a NUL
  const legacy = tag(3, [
    textFrame("TT2\0", "Suffering"),
    textFrame("TAL\0", "Old album"),
    frame("COM\0", Buffer.from("\0eng\0note", "latin1")),
    textFrame("TALB", "Lost in the Dream"),
  ]);

  it("renames them, and lets a proper frame win", async () => {
    const out = editTag(legacy, {});
    expect(frameIds(out).sort()).toEqual(["COMM", "TALB", "TIT2"]);
    const { common } = await parseBuffer(Buffer.concat([out, AUDIO]), "audio/mpeg");
    expect(common).toMatchObject({ title: "Suffering", album: "Lost in the Dream" });
  });

  it("rejects one it cannot translate", () => {
    expect(() => editTag(tag(3, [frame("PIC\0", Buffer.alloc(8))]), {})).toThrow("Unsupported ID3v2.2 frame PIC");
  });
});
