import { describe, it, expect } from "vitest";
import { artistChanges } from "./rename-artist";

const track = (path: string, artist: string | null, albumArtist: string | null = null) => ({
  path,
  tags: { artist, albumArtist },
});

describe("artistChanges", () => {
  it("retags only the old artist's tracks, matching a tag the folder name was cleaned from", () => {
    const changes = artistChanges(
      [
        track("ACDC/X/1.mp3", "AC/DC"),
        track("ACDC/X/2.mp3", "AC/DC feat. Guest", "AC/DC"),
        track("ACDC/X/CD2/3.mp3", "Guest"),
      ],
      "ACDC",
      "New",
    );
    expect(Object.fromEntries(changes)).toEqual({
      "ACDC/X/1.mp3": { artist: "New", albumArtist: "New" },
      "ACDC/X/2.mp3": { albumArtist: "New" },
    });
  });

  it("keeps a compilation's album artist", () => {
    const changes = artistChanges([track("VA/X/1.mp3", "Old", "Various Artists")], "Old", "New");
    expect(changes.get("VA/X/1.mp3")).toEqual({ artist: "New" });
  });

  it("refuses before anything is written when a track to retag is not an MP3", () => {
    expect(() => artistChanges([track("Old/X/1.flac", "Old")], "Old", "New")).toThrow(/MP3/);
    expect(artistChanges([track("Old/X/1.flac", "Guest")], "Old", "New").size).toBe(0);
  });
});
