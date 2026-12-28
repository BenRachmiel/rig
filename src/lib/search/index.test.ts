// @vitest-environment node
import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/lib/db";
import { indexLibrary, searchTracks } from "./index";

const dirs = await vi.hoisted(async () => {
  const root = await (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/search-");
  return { root, music: root + "/music" };
});
vi.mock("@/lib/env", () => ({ DATA_DIR: dirs.root + "/data" }));
const tags = vi.hoisted(() => ({}) as Record<string, object>);
vi.mock("music-metadata", () => ({
  parseFile: vi.fn(async (file: string) => {
    const common = tags[file.split("/music/")[1]];
    if (!common) throw new Error("not audio");
    return { common };
  }),
}));

const skip = dirs.music + "/_inbox";
const put = async (rel: string, common?: object, body = "x") => {
  const file = path.join(dirs.music, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  if (common) tags[rel] = common;
};
const index = () => indexLibrary(db(), dirs.music, skip);
const find = (text: string) => searchTracks(db(), text, 10);

beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(async () => {
  vi.restoreAllMocks();
  closeDb();
  await fs.rm(dirs.root, { recursive: true, force: true });
});

describe("the search index", () => {
  it("finds a track by its lyrics, without accents or timestamps", async () => {
    await put("A/B/01 - One.mp3", { title: "One", lyrics: [{ text: "[00:01.00]Sous le ciel étoilé\n[00:05.00]we drive" }] });
    await index();
    expect(find("etoile")).toMatchObject([{ path: "A/B/01 - One.mp3", title: "One", artist: "A", album: "B" }]);
    expect(find("etoile")[0].lyric).toContain("étoilé we drive");
    expect(find("00 01")).toEqual([]);
  });

  it("searches tags, every word of the query, and says when lyrics did not match", async () => {
    await put("A/B/01 - One.mp3", { title: "One", genre: ["Shoegaze"], year: 1991, lyrics: [{ syncText: [{ text: "hello" }] }] });
    await index();
    expect(find("shoeg 1991")).toMatchObject([{ lyric: null, genre: "Shoegaze", year: "1991" }]);
    expect(find("shoegaze 1992")).toEqual([]);
    expect(find("hello")[0].lyric).toBe("hello");
  });

  it("takes query syntax as plain words", async () => {
    await put("A/B/01 - One.mp3", { title: "One" });
    await index();
    expect(() => find('one" OR (NEAR *')).not.toThrow();
    expect(find("\"-:")).toEqual([]);
  });

  it("reads only what changed, drops what is gone, and leaves the inbox out", async () => {
    await put("A/B/01 - One.mp3", { title: "Before" });
    await put("_inbox/x/01 - Rip.mp3", { title: "Rip" });
    await index();
    expect(find("rip")).toEqual([]);

    tags["A/B/01 - One.mp3"] = { title: "After" };
    await index();
    expect(find("before")).toHaveLength(1);
    await put("A/B/01 - One.mp3", { title: "After" }, "longer");
    await index();
    expect(find("before")).toEqual([]);
    expect(find("after")).toHaveLength(1);

    await fs.rm(path.join(dirs.music, "A"), { recursive: true });
    await index();
    expect(find("after")).toEqual([]);
  });

  it("goes on past a folder it cannot list, keeping what it knew of it", async () => {
    await put("A/B/01 - One.mp3", { title: "Kept" });
    await put("C/D/01 - Two.mp3", { title: "Going" });
    await index();
    await fs.rm(path.join(dirs.music, "C"), { recursive: true });
    await put("E/F/01 - Three.mp3", { title: "Added" });
    const readdir = fs.readdir;
    vi.spyOn(fs, "readdir").mockImplementation((async (dir: string, options: never) => {
      if (dir.endsWith("/music/A")) throw Object.assign(new Error("denied"), { code: "EACCES" });
      return readdir(dir, options);
    }) as typeof fs.readdir);
    await index();
    expect(find("kept")).toHaveLength(1);
    expect(find("added")).toHaveLength(1);
    expect(find("going")).toEqual([]);
  });

  it("goes on past a file it cannot read, and tries it again", async () => {
    await put("A/B/02 - Broken.mp3");
    await put("A/B/03 - Fine.mp3", { title: "Fine" });
    await index();
    expect(find("broken")).toHaveLength(1);
    tags["A/B/02 - Broken.mp3"] = { title: "Mended" };
    await index();
    expect(find("mended")).toHaveLength(1);
  });
});
