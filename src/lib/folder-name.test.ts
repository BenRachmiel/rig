import { describe, it, expect } from "vitest";
import { artistFolder, artistPath, cleanFilename } from "./folder-name";

describe("cleanFilename", () => {
  // Has to agree with gain's clean_filename (gain/backend/src/util.rs)
  it.each([
    ["AC/DC", "ACDC"],
    ['What? <Is> "This": *|\\', "What Is This"],
    ["...And Justice for All.", "And Justice for All"],
    [" Spaced . ", "Spaced"],
  ])("turns %j into %j", (name, folder) => {
    expect(cleanFilename(name)).toBe(folder);
  });
});

describe("artistFolder", () => {
  it.each(["..", "???", " "])("refuses %j, which leaves no folder name", (name) => {
    expect(() => artistFolder(name)).toThrow();
  });
});

describe("artistPath", () => {
  it("puts a loose file at the root inside the artist folder", () => {
    expect(artistPath("song.mp3", "New")).toBe("New/song.mp3");
  });

  it("replaces the artist folder and keeps the rest", () => {
    expect(artistPath("Old/song.mp3", "New")).toBe("New/song.mp3");
    expect(artistPath("Old/Album/01 - a.mp3", "AC/DC")).toBe("ACDC/Album/01 - a.mp3");
  });
});
