import { describe, expect, it } from "vitest";
import { shelfAlbums } from "./artist-albums";
import type { AlbumSummary, LibraryEntry } from "@/types/api";

const dir = (name: string): LibraryEntry => ({ name, type: "directory", path: `A/${name}` });
const indexed = (name: string, year: number) => ({ id: name, name, year, coverArt: `c-${year}` }) as AlbumSummary;

describe("shelfAlbums", () => {
  it("puts the newest first and those of unknown year last, by name", () => {
    const albums = shelfAlbums("A", [dir("Old"), dir("Zed"), dir("New"), dir("Bare")], [indexed("Old", 1990), indexed("New", 2020)]);
    expect(albums.map((a) => a.name)).toEqual(["New", "Old", "Bare", "Zed"]);
  });

  it("matches preamp's album to its folder, whose name drops some characters", () => {
    const [album] = shelfAlbums("A", [dir("Who Me")], [indexed("Who? Me", 2001)]);
    expect(album.indexed?.name).toBe("Who? Me");
    expect(album.coverSrc).toContain("getCoverArt?id=c-2001");
  });

  it("falls back to the folder's cover for an unindexed album, and leaves out files", () => {
    const albums = shelfAlbums("A B", [dir("#1"), { name: "x.mp3", type: "file", path: "A B/x.mp3" }], []);
    expect(albums).toHaveLength(1);
    expect(albums[0].indexed).toBeUndefined();
    expect(albums[0].coverSrc).toContain("/api/library/cover?dir=");
    expect(albums[0].href).toBe("/library/A%20B/%231");
  });
});
