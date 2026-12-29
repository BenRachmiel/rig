import fs from "node:fs/promises";
import { afterAll, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/lib/db";
import { emptyState } from "@/lib/discover/store";
import { nextRequest } from "@/test-helpers";

const dirs = await vi.hoisted(async () => {
  const fs = await import("node:fs/promises");
  const root = await fs.mkdtemp((await import("node:os")).tmpdir() + "/about-route-");
  await fs.mkdir(root + "/music/Artist/Album", { recursive: true });
  return { root };
});
const findAlbum = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => ({ MUSIC_DIR: dirs.root + "/music", DATA_DIR: dirs.root + "/data" }));
vi.mock("@/lib/about/artist", () => ({ findAlbum, findArtist: vi.fn() }));
vi.mock("@/lib/discover/service", () => ({
  getState: async () => ({ ...emptyState(), links: { g: { at: 0, relations: [{ type: "discogs", url: { resource: "https://d/1" } }] } } }),
}));

import { GET } from "./route";

const get = (query: string) => GET(nextRequest(`http://rig/api/library/about?${query}`));
afterAll(async () => {
  closeDb();
  await fs.rm(dirs.root, { recursive: true, force: true });
});

describe("GET /api/library/about", () => {
  it("looks up only what is in the library", async () => {
    expect((await get("artist=Nobody")).status).toBe(404);
    expect((await get("artist=Artist&album=Nothing")).status).toBe(404);
    expect((await get(`artist=${encodeURIComponent("..")}`)).status).not.toBe(200);
    expect((await get("artist=Artist%2FAlbum")).status).toBe(400);
    expect(findAlbum).not.toHaveBeenCalled();
  });

  it("answers with the article and links, and 502 when a service fails", async () => {
    findAlbum.mockRejectedValueOnce(new Error("MusicBrainz returned 503"));
    expect((await get("artist=Artist&album=Album")).status).toBe(502);
    findAlbum.mockResolvedValueOnce({ entity: "release-group", mbid: "g", article: null });
    const about = {
      article: null,
      links: [
        { label: "MusicBrainz", url: "https://musicbrainz.org/release-group/g" },
        { label: "Discogs", url: "https://d/1" },
      ],
    };
    expect(await (await get("artist=Artist&album=Album")).json()).toMatchObject({ about });

    vi.spyOn(console, "warn").mockImplementation(() => {});
    findAlbum.mockRejectedValueOnce(new Error("busy"));
    expect(await (await get("artist=Artist&album=Album&refresh=1")).json()).toMatchObject({ about, failed: true });
  });
});
