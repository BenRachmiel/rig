import fs from "node:fs/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeDb, db } from "@/lib/db";
import { getState } from "@/lib/discover/service";
import { matchOf, readCredits } from "./of";

const root = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/of-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: root + "/data", MUSIC_DIR: root + "/music" }));
const asked = vi.hoisted(() => vi.fn<(url: string) => Promise<unknown>>());
vi.mock("@/lib/musicbrainz", async (original) => ({
  ...(await original<typeof import("@/lib/musicbrainz")>()),
  fetchMusicBrainzInTurn: asked,
}));

const debut = (id: string, by: string) => ({ id, title: "Debut", "primary-type": "Album", "artist-credit": [{ name: "Band", artist: { id: by, name: "Band" } }] });
/** MusicBrainz, whose first answer waits until `release`. */
function slow(groups: (url: string) => object[]) {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  asked.mockImplementation(async (url) => {
    if (asked.mock.calls.length === 1) await gate;
    return url.includes("/release-group?query") ? { "release-groups": groups(url) } : {};
  });
  return release;
}

beforeEach(() => fs.mkdir(root + "/music/Band/Debut", { recursive: true }));
afterEach(async () => {
  closeDb();
  delete (globalThis as { __discover?: unknown }).__discover;
  asked.mockReset();
  await fs.rm(root, { recursive: true, force: true });
});

it("does not keep a miss for an artist who was matched while the album was looked up", async () => {
  // Two artists of the name have such an album, so without knowing which there is no answer
  const release = slow((url) => (url.includes("arid") ? [debut("right", "b1")] : [debut("right", "b1"), debut("wrong", "b2")]));
  const early = matchOf("Band", "Debut");
  await vi.waitFor(() => expect(asked).toHaveBeenCalled());
  (await getState()).artists.Band = { mbid: "b1", at: Date.now() };
  release();
  expect((await early).mbid).toBeUndefined();
  expect((await matchOf("Band", "Debut")).mbid).toBe("right");
});

it("does not take the old artist for the one an admin corrected it to meanwhile", async () => {
  const release = slow(() => [debut("rg", "auto")]);
  const early = matchOf("Band", null);
  await vi.waitFor(() => expect(asked).toHaveBeenCalled());
  (await getState()).overrides.Band = "corrected";
  release();
  await early;
  expect((await matchOf("Band", null)).mbid).toBe("corrected");
});

it("serves credits looked up before editions were kept, while MusicBrainz is down", async () => {
  db().prepare("INSERT INTO about VALUES (?, ?, ?)").run(JSON.stringify(["credits", "rg"]), Date.now(), "true");
  db().exec("PRAGMA user_version = 4");
  closeDb();
  asked.mockRejectedValue(new Error("busy"));
  await expect(readCredits("rg")).resolves.toMatchObject({ found: null });
  await vi.waitFor(() => expect(asked).toHaveBeenCalled());
});
