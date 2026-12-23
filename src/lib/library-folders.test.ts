import { describe, it, expect, vi, beforeEach } from "vitest";
import { artistFolderFor } from "./artist-folder";
import { browseTracks } from "./browse-tracks";
import * as libraryApi from "./library-api";

beforeEach(() => vi.restoreAllMocks());

describe("artistFolderFor", () => {
  it("keeps a name that is a folder", async () => {
    vi.spyOn(libraryApi, "entryExists").mockResolvedValue(true);
    expect(await artistFolderFor("Dot.")).toBe("Dot.");
  });

  it("falls back to gain's spelling of a tag", async () => {
    const exists = vi.spyOn(libraryApi, "entryExists").mockResolvedValue(false);
    expect(await artistFolderFor("What?")).toBe("What");
    expect(await artistFolderFor("AC/DC")).toBe("ACDC");
    expect(exists).toHaveBeenCalledTimes(1);
  });
});

describe("browseTracks", () => {
  it("includes the tracks in subfolders", async () => {
    vi.spyOn(libraryApi, "browse").mockImplementation(async (dir) => ({
      entries:
        dir === "A/X"
          ? [
              { name: "CD2", path: "A/X/CD2", type: "directory" as const },
              { name: "1.mp3", path: "A/X/1.mp3", type: "file" as const },
            ]
          : [{ name: "2.mp3", path: "A/X/CD2/2.mp3", type: "file" as const }],
    }));
    expect(await browseTracks("A/X")).toEqual(["A/X/CD2/2.mp3", "A/X/1.mp3"]);
  });
});
