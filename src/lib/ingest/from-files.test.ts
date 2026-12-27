import { describe, expect, it } from "vitest";
import { editionFromFiles } from "./from-files";
import { folder, track } from "./fixtures";

describe("editionFromFiles", () => {
  it("takes names and numbers from the tags", () => {
    const { release, tracks } = editionFromFiles([
      folder("F1", "Demo", [
        track("T1", "b.mp3", 10, { title: "Two", artist: "A", album: "Tapes", year: 1999, track: "2/2" }),
        track("T2", "a.mp3", 20, { title: "One", artist: "A", album: "Tapes", track: "1/2" }),
      ]),
    ]);
    expect(release).toMatchObject({ artist: "A", album: "Tapes", year: "1999", releaseGroup: null, warning: undefined });
    expect(release.tracks.map((t) => [t.position, t.title])).toEqual([["1-1", "One"], ["1-2", "Two"]]);
    expect(tracks).toEqual({ T2: "1-1", T1: "1-2" });
  });

  it("falls back to the folder and file names", () => {
    const { release } = editionFromFiles([
      folder("F1", "Band - Basement", [track("T1", "01 - Intro.mp3", 10), track("T2", "02. Outro.mp3", 10)]),
    ]);
    expect(release).toMatchObject({ artist: "Band", album: "Basement", year: "" });
    expect(release.tracks.map((t) => t.title)).toEqual(["Intro", "Outro"]);
  });

  it("keeps discs apart", () => {
    const { tracks } = editionFromFiles([
      folder("F1", "X/CD1", [track("T1", "01 a.mp3", 1)]),
      folder("F2", "X/CD2", [track("T2", "01 b.mp3", 1)]),
    ]);
    expect(tracks).toEqual({ T1: "1-1", T2: "2-1" });
  });

  it("numbers in file order, and says so, when numbers are missing or repeat", () => {
    for (const files of [["a.mp3", "b.mp3"], ["01 a.mp3", "01 b.mp3"]]) {
      const { release, tracks } = editionFromFiles([folder("F1", "X", files.map((f, i) => track(`T${i + 1}`, f, 1)))]);
      expect(tracks).toEqual({ T1: "1-1", T2: "1-2" });
      expect(release.warning).toContain("name order");
    }
  });

  it("leaves the artist to the owner when the tracks differ", () => {
    const { release } = editionFromFiles([
      folder("F1", "Mix", [track("T1", "1 a.mp3", 1, { artist: "A" }), track("T2", "2 b.mp3", 1, { artist: "B" })]),
    ]);
    expect(release.artist).toBe("");
    expect(release.tracks.map((t) => t.artist)).toEqual(["A", "B"]);
  });
});
