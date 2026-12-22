import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sampleLibrary, titleOf } from "./library";

let root: string;

async function touch(rel: string) {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "");
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "discover-lib-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("titleOf", () => {
  it.each([
    ["03 - Space Song.mp3", "Space Song"],
    ["1-04 - Bring The Sun.mp3", "Bring The Sun"],
    ["Untitled.flac", "Untitled"],
    ["01 - 7 - Seven.mp3", "7 - Seven"],
  ])("%j -> %j", (file, title) => {
    expect(titleOf(file)).toBe(title);
  });
});

describe("sampleLibrary", () => {
  it("returns one entry per artist folder with the first track of the first album", async () => {
    await touch("Beach House/Depression Cherry/02 - Sparks.mp3");
    await touch("Beach House/Depression Cherry/01 - Levitation.mp3");
    await touch("Beach House/Bloom/01 - Myth.mp3");
    await touch("AIR/Moon Safari/01 - La Femme d'Argent.mp3");

    expect(await sampleLibrary(root)).toEqual([
      { artist: "AIR", title: "La Femme d'Argent" },
      { artist: "Beach House", title: "Myth" },
    ]);
  });

  it("skips staging folders, hidden folders, loose files and Various Artists", async () => {
    await touch("_slskd/Someone/Album/01 - Track.mp3");
    await touch(".hidden/Album/01 - Track.mp3");
    await touch("Various Artists/Comp/01 - Track.mp3");
    await touch("CLAUDE.md");
    await touch("Real Artist/Album/01 - Track.mp3");

    expect((await sampleLibrary(root)).map((s) => s.artist)).toEqual(["Real Artist"]);
  });

  it("gives a null title for a folder with no audio, such as cover art only", async () => {
    await touch("Kendrick Lamar/good kid, m.A.A.d city/cover.jpg");
    expect(await sampleLibrary(root)).toEqual([{ artist: "Kendrick Lamar", title: null }]);
  });

  it("falls through an empty album to the next one that has audio", async () => {
    await touch("Artist/A Empty/cover.jpg");
    await touch("Artist/B Full/01 - Found.mp3");
    expect(await sampleLibrary(root)).toEqual([{ artist: "Artist", title: "Found" }]);
  });

  it("recognizes audio extensions case-insensitively and ignores other files", async () => {
    await touch("Artist/Album/cover.jpg");
    await touch("Artist/Album/01 - Loud.MP3");
    expect(await sampleLibrary(root)).toEqual([{ artist: "Artist", title: "Loud" }]);
  });

  it("returns an empty list for an empty library", async () => {
    expect(await sampleLibrary(root)).toEqual([]);
  });

  it("throws when the library path does not exist", async () => {
    await expect(sampleLibrary(path.join(root, "missing"))).rejects.toThrow();
  });
});
