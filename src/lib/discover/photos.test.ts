import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { REFRESH_MS } from "./crawl";
import { fetchPhotos, MAX_FAILURES_IN_A_ROW } from "./photos";
import { emptyState, type State } from "./store";

const NOW = 1_000_000_000_000;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 1]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 2]);

let root: string;
let state: State;
/** Answers by URL prefix; a missing one is a 404. */
let answers: Record<string, () => Response>;
const request = vi.fn(async (url: string) => {
  const hit = Object.keys(answers).find((prefix) => url.startsWith(prefix));
  return hit ? answers[hit]() : new Response(null, { status: 404 });
});
const save = vi.fn(async () => {});

const mb = (mbid: string) => `https://musicbrainz.org/ws/2/artist/${mbid}?`;
const commons = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?`;
const relations = (...urls: [type: string, resource: string][]) => () =>
  Response.json({ relations: urls.map(([type, resource]) => ({ type, url: { resource } })) });
const image = (file: string) => relations(["image", `https://commons.wikimedia.org/wiki/File:${file}`]);

async function artist(name: string, mbid: string | null) {
  await fs.mkdir(path.join(root, name), { recursive: true });
  state.library.push(name);
  state.artists[name] = { mbid, at: NOW };
}
const run = (now = NOW) => fetchPhotos(root, state, save, { now, pauseMs: 0 });
const read = (rel: string) => fs.readFile(path.join(root, rel));

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "photos-"));
  state = emptyState();
  answers = {};
  vi.clearAllMocks();
  vi.stubGlobal("fetch", request);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await fs.rm(root, { recursive: true, force: true });
});

describe("fetchPhotos", () => {
  it("saves the picture MusicBrainz links to, and does not ask again", async () => {
    await artist("ABBA", "m1");
    answers = { [mb("m1")]: image("ABBA_%26_co.jpg"), [commons("ABBA_%26_co.jpg")]: () => new Response(JPEG) };

    expect(await run()).toEqual({ saved: 1, failed: [] });
    expect(await read("ABBA/artist.jpg")).toEqual(JPEG);
    expect(await fs.readdir(path.join(root, "ABBA"))).toEqual(["artist.jpg"]);
    expect(save).toHaveBeenCalled();

    request.mockClear();
    expect(await run(NOW + 2 * REFRESH_MS)).toEqual({ saved: 0, failed: [] });
    expect(request).not.toHaveBeenCalled();
  });

  it("falls back to the picture on Wikidata, named by what it is", async () => {
    await artist("Björk", "m1");
    answers = {
      [mb("m1")]: relations(["image", "https://example.com/x.jpg"], ["wikidata", "https://www.wikidata.org/wiki/Q42"]),
      "https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=Q42&": () =>
        Response.json({ claims: { P18: [{ mainsnak: { datavalue: { value: "A b?.png" } } }] } }),
      [commons("A%20b%3F.png")]: () => new Response(PNG),
    };
    expect((await run()).saved).toBe(1);
    expect(await read("Björk/artist.png")).toEqual(PNG);
    expect(request.mock.calls.some(([url]) => url.includes("example.com"))).toBe(false);
  });

  it("remembers an artist without a picture until that goes stale", async () => {
    await artist("Nobody", "m1");
    answers = { [mb("m1")]: relations() };
    await run();
    await run(NOW + REFRESH_MS);
    expect(request).toHaveBeenCalledTimes(1);
    await run(NOW + REFRESH_MS + 1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("treats a file that is not a JPEG or PNG as no picture", async () => {
    await artist("A", "m1");
    answers = { [mb("m1")]: image("a.jpg"), [commons("a.jpg")]: () => new Response("<html>") };
    expect(await run()).toEqual({ saved: 0, failed: [] });
    expect(await fs.readdir(path.join(root, "A"))).toEqual([]);
  });

  it("looks up nothing for an unmatched artist or one with a picture of the user's", async () => {
    await artist("Unmatched", null);
    await artist("Mine", "m1");
    await fs.writeFile(path.join(root, "Mine", "Artist.PNG"), "mine");
    await run();
    expect(request).not.toHaveBeenCalled();
    expect((await read("Mine/Artist.PNG")).toString()).toBe("mine");
  });

  describe("after the match is corrected", () => {
    beforeEach(async () => {
      await artist("Can", "wrong");
      answers = {
        [mb("wrong")]: image("wrong.jpg"),
        [commons("wrong.jpg")]: () => new Response(JPEG),
        [mb("right")]: image("right.png"),
        [commons("right.png")]: () => new Response(PNG),
        [mb("none")]: relations(),
      };
      await run();
    });

    it("replaces its own picture", async () => {
      state.overrides.Can = "right";
      expect((await run()).saved).toBe(1);
      expect(await fs.readdir(path.join(root, "Can"))).toEqual(["artist.png"]);
    });

    it("removes its own picture when the right artist has none", async () => {
      state.overrides.Can = "none";
      await run();
      expect(await fs.readdir(path.join(root, "Can"))).toEqual([]);
    });

    it("keeps a picture the user put in its place", async () => {
      await fs.writeFile(path.join(root, "Can", "artist.jpg"), "mine");
      state.overrides.Can = "right";
      await run();
      expect((await read("Can/artist.jpg")).toString()).toBe("mine");
      expect(await fs.readdir(path.join(root, "Can"))).toEqual(["artist.jpg"]);
    });
  });

  it("passes over an artist whose folder has gone since the library was read", async () => {
    await artist("Renamed", "m1");
    await artist("ABBA", "m2");
    await fs.rmdir(path.join(root, "Renamed"));
    answers = { [mb("m2")]: image("a.jpg"), [commons("a.jpg")]: () => new Response(JPEG) };
    expect(await run()).toEqual({ saved: 1, failed: [] });
    expect(await read("ABBA/artist.jpg")).toEqual(JPEG);
  });

  it("reports a failed request, carries on, and tries that artist again next time", async () => {
    await artist("A", "m1");
    await artist("B", "m2");
    answers = {
      [mb("m1")]: () => new Response(null, { status: 503 }),
      [mb("m2")]: image("b.jpg"),
      [commons("b.jpg")]: () => new Response(JPEG),
    };
    expect(await run()).toEqual({ saved: 1, failed: [{ artist: "A", error: "MusicBrainz returned 503" }] });
    answers[mb("m1")] = image("b.jpg");
    expect((await run()).saved).toBe(1);
  });

  it("waits and asks again when MusicBrainz is busy", async () => {
    await artist("A", "m1");
    let busy = 2;
    answers = {
      [mb("m1")]: () => (busy-- > 0 ? new Response(null, { status: 503 }) : image("a.jpg")()),
      [commons("a.jpg")]: () => new Response(JPEG),
    };
    expect(await run()).toEqual({ saved: 1, failed: [] });
  });

  it("gives up when every request fails", async () => {
    for (let i = 0; i < MAX_FAILURES_IN_A_ROW + 3; i++) await artist(`A${i}`, `m${i}`);
    vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed"); });
    expect((await run()).failed).toHaveLength(MAX_FAILURES_IN_A_ROW);
  });
});
