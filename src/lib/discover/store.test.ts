import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { emptyState, loadState, saveState, type State } from "./store";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "discover-store-"));
  file = path.join(dir, "data", "discover.json");
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("loadState", () => {
  it("starts empty when the file does not exist", async () => {
    expect(await loadState(file)).toEqual(emptyState());
  });

  it("round-trips what was saved", async () => {
    const state: State = {
      library: ["Beach House", "Nobody"],
      clusters: { dreamy: ["Beach House"] },
      dismissed: ["z"],
      artists: { "Beach House": { mbid: "m1", at: 5 }, Nobody: { mbid: null, at: 6 } },
      overrides: { Anri: "m2" },
      graph: { m1: [{ artist_mbid: "x", name: "X", score: 3 }] },
      fetched: { m1: 7 },
      albums: { m1: { at: 8, items: [{ mbid: "g", name: "Bloom", year: "2012", listens: 9 }] } },
      photos: { "Beach House": { mbid: "m1", at: 9, hash: "h" } },
      links: { m1: { at: 10, relations: [{ type: "wikidata", url: { resource: "https://www.wikidata.org/wiki/Q1" } }] } },
    };
    await saveState(file, state);
    expect(await loadState(file)).toEqual(state);
  });

  it("fills in sections missing from an older file", async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ artists: { A: { mbid: "m", at: 1 } } }));
    const state = await loadState(file);
    expect(state.artists.A.mbid).toBe("m");
    expect(state.overrides).toEqual({});
    expect(state.library).toEqual([]);
    expect(state.clusters).toEqual({});
    expect(state.dismissed).toEqual([]);
    expect(state.graph).toEqual({});
    expect(state.fetched).toEqual({});
    expect(state.albums).toEqual({});
    expect(state.photos).toEqual({});
  });

  it("throws on a corrupt file instead of starting over", async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, "{not json");
    await expect(loadState(file)).rejects.toThrow(SyntaxError);
  });

  it("throws on read errors other than a missing file", async () => {
    await fs.mkdir(file, { recursive: true });
    await expect(loadState(file)).rejects.toThrow();
  });
});

describe("saveState", () => {
  it("creates the parent directory and leaves no temp file behind", async () => {
    await saveState(file, emptyState());
    expect(await fs.readdir(path.dirname(file))).toEqual(["discover.json"]);
  });

  it("flushes the temp file to disk before renaming it into place", async () => {
    const order: string[] = [];
    const { open, rename } = fs;
    const openSpy = vi.spyOn(fs, "open").mockImplementation(async (...args) => {
      const handle = await open(...args);
      const sync = handle.sync.bind(handle);
      handle.sync = async () => {
        order.push("sync");
        await sync();
      };
      return handle;
    });
    const renameSpy = vi.spyOn(fs, "rename").mockImplementation(async (...args) => {
      order.push("rename");
      await rename(...args);
    });

    await saveState(file, emptyState());
    openSpy.mockRestore();
    renameSpy.mockRestore();

    expect(order).toEqual(["sync", "rename"]);
  });

  it("replaces an earlier save", async () => {
    await saveState(file, emptyState());
    await saveState(file, { ...emptyState(), overrides: { A: "m" } });
    expect((await loadState(file)).overrides).toEqual({ A: "m" });
  });
});
