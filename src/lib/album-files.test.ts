import { describe, it, expect, vi, beforeEach } from "vitest";
import { albumCoverDir, albumFiles } from "./album-files";
import * as libraryApi from "./library-api";
import { reverbApi } from "./reverb-api";

/** Path on rig's side → the tags of that file. */
let library: Record<string, { artist: string | null; albumArtist?: string; album: string | null }>;

const found = (albums: object[]) =>
  new Response(JSON.stringify({ "subsonic-response": { status: "ok", searchResult3: { album: albums } } }));

const preampHas = (...paths: string[]) =>
  vi.spyOn(reverbApi, "getAlbum").mockResolvedValue({ song: paths.map((path) => ({ path })) } as never);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () =>
    found([
      { id: "other", name: "What?", artist: "Someone Else" },
      { id: "mine", name: "What?", artist: "AC/DC" },
    ]),
  ));
  library = {
    "ACDC/What/01.mp3": { artist: "AC/DC", album: "What?" },
    "ACDC/What/02.mp3": { artist: "AC/DC", album: "What?" },
  };
  vi.spyOn(libraryApi, "entryExists").mockImplementation(async (path) => path in library);
  vi.spyOn(libraryApi, "readTags").mockImplementation(async (path) => library[path] as never);
  vi.spyOn(libraryApi, "browse").mockImplementation(async (dir) => ({
    entries: Object.keys(library)
      .filter((path) => path.startsWith(`${dir!}/`))
      .map((path) => ({ name: path.slice(dir!.length + 1), path, type: "file" as const })),
  }));
});

describe("albumFiles", () => {
  it("finds the files from preamp's paths, whatever its mount point and the tags say", async () => {
    const getAlbum = preampHas("/data/music/ACDC/What/01.mp3", "/data/music/ACDC/What/02.mp3");

    expect(await albumFiles("AC/DC", "What?")).toEqual(["ACDC/What/01.mp3", "ACDC/What/02.mp3"]);
    expect(getAlbum).toHaveBeenCalledWith("mine");
  });

  it("goes by the album artist when tracks have their own performers", async () => {
    preampHas("/data/music/ACDC/What/01.mp3");
    library["ACDC/What/01.mp3"] = { artist: "A Guest", albumArtist: "AC/DC", album: "What?" };

    expect(await albumFiles("AC/DC", "What?")).toEqual(["ACDC/What/01.mp3"]);
  });

  it("refuses when preamp has no album of exactly that artist and name", async () => {
    await expect(albumFiles("acdc", "What?")).rejects.toThrow(/not found/);
  });

  it("refuses when a file is not where preamp says", async () => {
    preampHas("/data/music/ACDC/Gone/01.mp3");
    await expect(albumFiles("AC/DC", "What?")).rejects.toThrow(/not in the library/);
  });

  it("refuses when a file's tags belong to another album", async () => {
    library["ACDC/What/01.mp3"] = { artist: "AC/DC", album: "Different" };
    preampHas("/data/music/ACDC/What/01.mp3");
    await expect(albumFiles("AC/DC", "What?")).rejects.toThrow(/tagged/);
  });
});

describe("albumCoverDir", () => {
  it("is the folder holding the album", async () => {
    preampHas("/m/ACDC/What/01.mp3", "/m/ACDC/What/02.mp3");
    expect(await albumCoverDir("AC/DC", "What?")).toBe("ACDC/What");
  });

  it("allows other artists' tracks of the same album, as on a compilation", async () => {
    library["ACDC/What/03.mp3"] = { artist: "Guest", album: "What?" };
    preampHas("/m/ACDC/What/01.mp3");
    expect(await albumCoverDir("AC/DC", "What?")).toBe("ACDC/What");
  });

  it("refuses a folder shared with another album", async () => {
    library["ACDC/What/03.mp3"] = { artist: "AC/DC", album: "Different" };
    preampHas("/m/ACDC/What/01.mp3");
    await expect(albumCoverDir("AC/DC", "What?")).rejects.toThrow(/other albums/);
  });

  it("refuses an artist folder", async () => {
    library = { "ACDC/01.mp3": { artist: "AC/DC", album: "What?" } };
    preampHas("/m/ACDC/01.mp3");
    await expect(albumCoverDir("AC/DC", "What?")).rejects.toThrow(/album folder/);
  });

  it("refuses an album split over several folders", async () => {
    library["ACDC/Other/02.mp3"] = { artist: "AC/DC", album: "What?" };
    preampHas("/m/ACDC/What/01.mp3", "/m/ACDC/Other/02.mp3");
    await expect(albumCoverDir("AC/DC", "What?")).rejects.toThrow(/album folder/);
  });
});
