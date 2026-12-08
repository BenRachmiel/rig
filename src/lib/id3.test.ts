import { describe, it, expect } from "vitest";
import { editTag, tagLength } from "./id3";
import { tag, textFrame, frame, frameIds } from "./id3-fixtures";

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
