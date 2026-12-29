import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveMatch } from "@/lib/about/rows";
import { closeDb, db } from "@/lib/db";
import { indexLibrary } from "./index";

const dir = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/prune-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

afterEach(async () => {
  closeDb();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("indexLibrary", () => {
  it("forgets the match of an album that is no longer there", async () => {
    const music = path.join(dir, "music");
    await fs.mkdir(path.join(music, "Band", "Debut"), { recursive: true });
    await fs.writeFile(path.join(music, "Band", "Debut", "01 - One.mp3"), "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    saveMatch(db(), "Band", "Debut", "rg");
    saveMatch(db(), "Band", "Deb", "other");
    await indexLibrary(db(), music, "");
    expect(db().prepare("SELECT album FROM album_match").all()).toEqual([expect.objectContaining({ album: "Debut" })]);
  });
});
