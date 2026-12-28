import fs from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { nextRequest } from "@/test-helpers";

const dirs = await vi.hoisted(async () => {
  const fs = await import("node:fs/promises");
  const root = await fs.mkdtemp((await import("node:os")).tmpdir() + "/about-route-");
  await fs.mkdir(root + "/music/Artist/Album", { recursive: true });
  return { root };
});
const aboutAlbum = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => ({ MUSIC_DIR: dirs.root + "/music", DATA_DIR: dirs.root + "/data" }));
vi.mock("@/lib/about/lookup", () => ({ aboutAlbum }));
vi.mock("@/lib/about/artist", () => ({ aboutArtist: vi.fn(), knownAlbum: vi.fn() }));
vi.mock("@/lib/discover/service", () => ({ getState: vi.fn() }));

import { GET } from "./route";

const get = (query: string) => GET(nextRequest(`http://rig/api/library/about?${query}`));
afterAll(() => fs.rm(dirs.root, { recursive: true, force: true }));

describe("GET /api/library/about", () => {
  it("looks up only what is in the library", async () => {
    expect((await get("artist=Nobody")).status).toBe(404);
    expect((await get("artist=Artist&album=Nothing")).status).toBe(404);
    expect((await get(`artist=${encodeURIComponent("..")}`)).status).not.toBe(200);
    expect((await get("artist=Artist%2FAlbum")).status).toBe(400);
    expect(aboutAlbum).not.toHaveBeenCalled();
  });

  it("answers with the article, and 502 when a service fails", async () => {
    aboutAlbum.mockRejectedValueOnce(new Error("MusicBrainz returned 503"));
    expect((await get("artist=Artist&album=Album")).status).toBe(502);
    const about = { article: null, links: [] };
    aboutAlbum.mockResolvedValueOnce(about);
    const res = await get("artist=Artist&album=Album");
    expect(await res.json()).toMatchObject({ about });
    expect(await fs.readdir(path.join(dirs.root, "data", "about"))).toHaveLength(1);

    vi.spyOn(console, "warn").mockImplementation(() => {});
    aboutAlbum.mockRejectedValueOnce(new Error("busy"));
    expect(await (await get("artist=Artist&album=Album&refresh=1")).json()).toMatchObject({ about, failed: true });
  });
});
