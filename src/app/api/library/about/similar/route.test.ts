import fs from "node:fs/promises";
import { afterAll, describe, expect, it, vi } from "vitest";
import { emptyState } from "@/lib/discover/store";
import { nextRequest } from "@/test-helpers";

const dirs = await vi.hoisted(async () => {
  const fs = await import("node:fs/promises");
  const root = await fs.mkdtemp((await import("node:os")).tmpdir() + "/similar-route-");
  await fs.mkdir(root + "/music/Artist", { recursive: true });
  await fs.mkdir(root + "/music/Friend", { recursive: true });
  return { root };
});
vi.mock("@/lib/env", () => ({ MUSIC_DIR: dirs.root + "/music", DATA_DIR: dirs.root + "/data" }));
vi.mock("@/lib/discover/service", () => ({
  getState: async () => ({
    ...emptyState(),
    artists: { Artist: { mbid: "a", at: 0 }, Friend: { mbid: "f", at: 0 } },
    dismissed: ["no", "f"],
    graph: {
      a: [
        { artist_mbid: "s", name: "Stranger", score: 9 },
        { artist_mbid: "no", name: "Turned Down", score: 8 },
        { artist_mbid: "x", name: null, score: 7 },
        { artist_mbid: "f", name: "Friend", score: 6 },
        { artist_mbid: "a", name: "Artist", score: 5 },
      ],
    },
  }),
}));

import { GET } from "./route";

const get = (artist: string) => GET(nextRequest(`http://rig/api/library/about/similar?artist=${artist}`));
afterAll(() => fs.rm(dirs.root, { recursive: true, force: true }));

describe("GET /api/library/about/similar", () => {
  it("puts those in the library first, and leaves out the artist, the nameless and the turned down", async () => {
    expect(await (await get("Artist")).json()).toEqual({
      similar: [{ mbid: "f", name: "Friend", folder: "Friend" }, { mbid: "s", name: "Stranger" }],
    });
  });

  it("has nothing for an artist Discover has no list for", async () => {
    expect(await (await get("Friend")).json()).toEqual({ similar: [] });
  });
});
