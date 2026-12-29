import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { closeDb, db } from "@/lib/db";
import { emptyState, importStateFile, loadState, saveState, type State } from "./store";

const dir = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/discover-store-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const file = path.join(dir, "discover.json");
const full = (): State => ({
  library: ["Beach House", "Nobody"],
  clusters: { dreamy: ["Beach House"], empty: [] },
  dismissed: ["z", "a"],
  artists: { "Beach House": { mbid: "m1", at: 5 }, Nobody: { mbid: null, at: 6 } },
  overrides: { Anri: "m2" },
  graph: { m1: [{ artist_mbid: "x", name: "X", score: 3 }, { artist_mbid: "w", name: null, score: 1 }], m2: [] },
  fetched: { m1: 7 },
  albums: { m1: { at: 8, items: [{ mbid: "g", name: "Bloom", year: "2012", listens: 9 }] } },
  photos: { "Beach House": { mbid: "m1", at: 9, hash: null } },
  links: { m1: { at: 10, relations: [{ type: "wikidata", url: { resource: "https://www.wikidata.org/wiki/Q1" } }] } },
});

/** As a new process would see it. */
const reopened = () => {
  closeDb();
  return loadState(db());
};

beforeEach(async () => {
  closeDb();
  await fs.rm(dir, { recursive: true, force: true });
});
afterEach(closeDb);

describe("the state in the database", () => {
  it("starts empty", () => {
    expect(loadState(db())).toEqual(emptyState());
  });

  it("round-trips what was saved", () => {
    loadState(db());
    saveState(db(), full());
    expect(reopened()).toEqual(full());
  });

  it("writes changes and removals, in-place ones included", () => {
    const state = loadState(db());
    Object.assign(state, full());
    saveState(db(), state);
    delete state.overrides.Anri;
    state.dismissed.push("new");
    state.clusters = { other: ["Nobody"] };
    state.graph.m1.pop();
    saveState(db(), state);
    expect(reopened()).toEqual(state);
  });

  it("leaves rows alone that did not change", () => {
    const state = loadState(db());
    Object.assign(state, full());
    saveState(db(), state);
    const { n } = db().prepare("SELECT total_changes() AS n").get() as { n: number };
    saveState(db(), state);
    expect(db().prepare("SELECT total_changes() AS n").get()).toEqual({ n });
  });

  it("can be queried across", () => {
    loadState(db());
    saveState(db(), full());
    const rows = db().prepare("SELECT a.folder FROM artist a JOIN similar s ON s.mbid = a.mbid WHERE s.other = ?").all("x");
    expect(rows).toEqual([{ folder: "Beach House" }]);
  });
});

describe("importStateFile", () => {
  const write = async (text: string) => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, text);
  };

  it("takes over an older file once, filling in what it lacks, and keeps it", async () => {
    await write(JSON.stringify({ overrides: { A: "m" } }));
    importStateFile(db(), file);
    expect(reopened()).toEqual({ ...emptyState(), overrides: { A: "m" } });
    await write(JSON.stringify({ overrides: { B: "n" } }));
    importStateFile(db(), file);
    expect(reopened().overrides).toEqual({ A: "m" });
  });

  it("fails on a corrupt file, and tries it again", async () => {
    await write("{not json");
    expect(() => importStateFile(db(), file)).toThrow(SyntaxError);
    await write(JSON.stringify({ overrides: { A: "m" } }));
    importStateFile(db(), file);
    expect(loadState(db()).overrides).toEqual({ A: "m" });
  });

  it("has nothing to take on a new install", () => {
    importStateFile(db(), file);
    expect(loadState(db())).toEqual(emptyState());
  });
});
