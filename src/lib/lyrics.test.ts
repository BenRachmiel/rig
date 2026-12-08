import { describe, it, expect } from "vitest";
import { activeLineIndex } from "./lyrics";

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
