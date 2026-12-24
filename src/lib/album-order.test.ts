import { describe, it, expect } from "vitest";
import { albumArtistOf, compareTracks } from "./album-order";

describe("albumArtistOf", () => {
  it("prefers the album artist", () => {
    expect(albumArtistOf({ artist: "Jason Isbell", albumArtist: "Various Artists" })).toBe("Various Artists");
  });

  it("falls back to the track artist, then to nothing", () => {
    expect(albumArtistOf({ artist: "Jason Isbell", albumArtist: " " })).toBe("Jason Isbell");
    expect(albumArtistOf(null)).toBeNull();
  });
});

describe("compareTracks", () => {
  const file = (path: string, disc: number | null, track: number | null) => ({ path, tags: { disc, track } });

  it("orders by disc, then track, whatever the file names say", () => {
    const files = [file("a", 2, 1), file("b", 1, 2), file("c", null, 1)];
    expect(files.sort(compareTracks).map((f) => f.path)).toEqual(["c", "b", "a"]);
  });

  it("falls back to the path", () => {
    const files = [{ path: "b", tags: null }, { path: "a", tags: null }];
    expect(files.sort(compareTracks).map((f) => f.path)).toEqual(["a", "b"]);
  });
});
