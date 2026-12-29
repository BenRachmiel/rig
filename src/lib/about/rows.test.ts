import fs from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/lib/db";
import { creditsFor, saveCredits, saveMatch, saveTies, tiesFor } from "./rows";

const dir = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/rows-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

afterEach(async () => {
  closeDb();
  await fs.rm(dir, { recursive: true, force: true });
});

const nigel = { mbid: "n", name: "Nigel", roles: ["mixing", "producer"] };

describe("rows", () => {
  it("gives back credits and ties in order, replacing what was there", () => {
    saveCredits(db(), "rg", [{ mbid: "old", name: "Old", roles: ["vocals"] }]);
    saveCredits(db(), "rg", [nigel]);
    expect(creditsFor(db(), "rg")).toEqual([nigel]);

    const ties = { connections: [{ mbid: "n", name: "Nigel", why: "Member" }], releases: [{ mbid: "rg", title: "Debut", year: "2000" }] };
    saveTies(db(), "a", ties);
    saveTies(db(), "a", ties);
    expect(tiesFor(db(), "a")).toEqual(ties);
  });

  it("can be asked across: the albums someone worked on", () => {
    saveMatch(db(), "Band", "Debut", "rg");
    saveCredits(db(), "rg", [nigel]);
    const worked = db().prepare("SELECT DISTINCT m.album FROM credit c JOIN album_match m USING (release_group) WHERE c.person = ?").all("n");
    expect(worked).toEqual([{ album: "Debut" }].map((r) => expect.objectContaining(r)));
  });
});
