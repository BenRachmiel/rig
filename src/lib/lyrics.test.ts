import { describe, it, expect } from "vitest";
import { activeLineIndex, followIndex, lyricsInFile, lyricWindow, parseLrc } from "./lyrics";

const lines = [
  { start: 1000, value: "one" },
  { start: 2000, value: "two" },
  { start: 3000, value: "three" },
];

describe("activeLineIndex", () => {
  it("is -1 before the first line", () => {
    expect(activeLineIndex(lines, 999)).toBe(-1);
  });

  it("switches exactly on a line's start", () => {
    expect(activeLineIndex(lines, 2000)).toBe(1);
  });

  it("stays on the last line to the end", () => {
    expect(activeLineIndex(lines, 60_000)).toBe(2);
  });

  it("does not depend on lines being in time order", () => {
    expect(activeLineIndex([lines[2], lines[0], lines[1]], 2500)).toBe(2);
  });

  it("ignores lines without a timestamp", () => {
    expect(activeLineIndex([{ value: "plain" }], 5000)).toBe(-1);
  });
});

describe("lyricWindow", () => {
  const words = (all: typeof lines, ms: number) => {
    const { index, current, next } = lyricWindow(all, ms);
    return { index, current: current?.value ?? "", next: next?.value ?? "" };
  };

  const withBreak = [
    { start: 1000, value: "one" },
    { start: 2000, value: " " },
    { start: 3000, value: "three" },
  ];

  it("previews the first line during the intro", () => {
    expect(words(withBreak, 0)).toEqual({ index: -1, current: "", next: "one" });
  });

  it("holds the last sung line through a blank one and previews the next", () => {
    expect(words(withBreak, 2500)).toEqual({ index: 1, current: "one", next: "three" });
  });

  it("has nothing to preview after the last line", () => {
    expect(words(withBreak, 9000)).toEqual({ index: 2, current: "three", next: "" });
  });

  it("hands back the lines themselves, so their times can be sought", () => {
    expect(lyricWindow(withBreak, 2500)).toMatchObject({ current: { start: 1000 }, next: { start: 3000 } });
  });

  it("is empty without lines", () => {
    expect(words([], 0)).toEqual({ index: -1, current: "", next: "" });
  });
});

describe("followIndex", () => {
  const lines = [{ start: 0, value: "one" }, { start: 1000, value: "two" }, { start: 2000, value: "" }, { start: 3000, value: "  " }, { start: 4000, value: "five" }];

  it("is the sung line itself when it has words", () => {
    expect(followIndex(lines, 0)).toBe(0);
    expect(followIndex(lines, 1)).toBe(1);
    expect(followIndex(lines, 4)).toBe(4);
  });

  it("holds on the last sung line through blank lines", () => {
    expect(followIndex(lines, 2)).toBe(1);
    expect(followIndex(lines, 3)).toBe(1);
  });

  it("is -1 before the first line, or when no line has words", () => {
    expect(followIndex(lines, -1)).toBe(-1);
    expect(followIndex([{ start: 0, value: "" }, { start: 1, value: " " }], 1)).toBe(-1);
    expect(followIndex([], 0)).toBe(-1);
  });

  it("copes with an index past the end", () => {
    expect(followIndex(lines, 99)).toBe(4);
  });
});

describe("parseLrc", () => {
  it("reads times, repeated lines and gaps, in order", () => {
    expect(parseLrc("[ar:Someone]\n[00:20.5][00:01.25] Chorus\r\n[01:00.00]\nuntimed")).toEqual([
      { start: 1250, value: "Chorus" }, { start: 20500, value: "Chorus" }, { start: 60000, value: "" },
    ]);
  });
});

describe("lyricsInFile", () => {
  it("tells timed, plain, wordless and absent lyrics apart", () => {
    expect(lyricsInFile([{ syncText: [{}] }])).toBe("synced");
    expect(lyricsInFile([{ text: "[00:01.00] One" }])).toBe("synced");
    // music-metadata leaves syncText out of plain lyrics, whatever its types say
    expect(lyricsInFile([{ text: "One\nTwo" }])).toBe("plain");
    expect(lyricsInFile([{ text: "[instrumental]" }])).toBe("instrumental");
    expect(lyricsInFile([{ text: " " }])).toBeNull();
    expect(lyricsInFile()).toBeNull();
  });
});
