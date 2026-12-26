import { describe, expect, it } from "vitest";
import { candidate, folder, track } from "./fixtures";
import { matchTracks } from "./match";

describe("matchTracks", () => {
  const release = candidate("R1", "Bon Iver", "Bon Iver, Bon Iver", "2011", [["Perth", 262], ["Beth/Rest", 317], ["Wisconsin", 327], ["Come Talk to Me", 383]]);
  release.tracks[2].position = "2-1";
  release.tracks[3].position = "2-2";

  it("fits one folder to several discs, by title before length", () => {
    const rip = folder("F1", "Bon Iver", [
      track("T1", "01.mp3", 262, { title: "Perth", track: "1/4" }),
      track("T2", "02.mp3", 318, { title: "Beth - Rest", track: "2/4" }),
      track("T3", "03.mp3", 383, { title: "Come Talk To Me", track: "3/4" }),
      track("T4", "04.mp3", 327, { title: "Wisconsin", track: "4/4" }),
    ]);
    expect(matchTracks([rip], release)).toEqual({ tracks: { T1: "1-1", T2: "1-2", T3: "2-2", T4: "2-1" }, matched: 4, unplaced: [] });
  });

  it("goes by disc folder, number and length without titles", () => {
    const discs = [
      folder("F1", "Bon Iver/CD1", [track("T1", "01.mp3", 262), track("T2", "02.mp3", 317)]),
      folder("F2", "Bon Iver/CD2", [track("T3", "01.mp3", 327), track("T4", "02.mp3", 383)]),
    ];
    expect(matchTracks(discs, release)).toMatchObject({ tracks: { T1: "1-1", T2: "1-2", T3: "2-1", T4: "2-2" }, matched: 4 });
  });

  it("does not count another song of the same length as a match", () => {
    const rip = folder("F1", "x", [track("T1", "02 - Holocene.mp3", 262, { title: "Holocene" })]);
    expect(matchTracks([rip], release)).toEqual({ tracks: { T1: "1-2" }, matched: 0, unplaced: [] });
  });

  it("says what has no place", () => {
    const rip = folder("F1", "x", [track("T1", "01 - Perth.mp3", 262), track("T2", "09 - Other.mp3", 9)]);
    expect(matchTracks([rip], release)).toEqual({ tracks: { T1: "1-1" }, matched: 1, unplaced: ["09 - Other.mp3"] });
  });
});
