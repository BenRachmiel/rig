import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-share-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));

const { closeDb, db } = await import("@/lib/db");
const store = await import("@/lib/public-stats");

const answer = {
  range: "30d",
  bucket: "day",
  totals: { plays: 3, seconds: 600, artists: 1, albums: 1, songs: 1 },
  series: [{ bucket: "2026-01-02", plays: 3, seconds: 600 }],
  byHour: [3],
  topArtists: [{ id: "ar-1", name: "Artist", albumId: "al-1", plays: 3, seconds: 600 }],
  topAlbums: [{ id: "al-1", name: "Album", artist: "Artist", plays: 3, seconds: 600 }],
  topSongs: [{ id: "so-1", title: "Song", artist: "Artist", albumId: "al-1", plays: 3, seconds: 600 }],
  genres: [{ name: "Rock", plays: 3 }],
  username: "secret-name",
};

const art = () => new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
const subsonic = (body: object) => Response.json({ "subsonic-response": body });
const failure = (code: number) => subsonic({ status: "failed", error: { code, message: "internal error" } });
const library = (url: string) => {
  if (url.includes("getCoverArt")) return art();
  if (url.includes("getArtists")) return subsonic({ artists: { index: [{ artist: [{ name: "Artist", coverArt: "ar-1" }] }] } });
  if (url.includes("getAlbum")) return subsonic({ album: { song: [{ id: "so-0", track: 1 }, { id: "so-1", track: 2 }] } });
};
const answering = (stats: unknown) => async (url: string) => library(url) ?? Response.json(stats);
const preamp = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const asked = () => preamp.mock.calls.map(([url]) => url.replace("http://preamp:4534", ""));
beforeEach(() => {
  preamp.mockReset();
  preamp.mockImplementation(answering(answer));
  vi.stubGlobal("fetch", preamp);
  db().exec("DELETE FROM public_stats");
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

const snapshot = (showWhen = false) => store.takeSnapshot({ "remote-user": "sub-1" }, showWhen);
const alice = { subject: "sub-1", id: "7" };

describe("a snapshot", () => {
  it("asks preamp for the caller's own stats in every range, on their clock, naming no user", async () => {
    await store.takeSnapshot({ "remote-user": "sub-1" }, true, { tz: "60", zone: "Europe/Paris" });
    expect(asked()).toEqual([
      ...["7d", "30d", "90d", "1y", "all"].map((r) => `/admin/listening?range=${r}&tz=60&zone=Europe%2FParis`),
      "/rest/getArtists?f=json",
      "/rest/getAlbum?id=al-1&f=json",
      "/rest/getCoverArt?id=al-1&size=256&f=json",
      "/rest/getCoverArt?id=ar-1&size=256&f=json",
    ]);
    expect(preamp.mock.calls.every(([, init]) => JSON.stringify(init!.headers) === '{"remote-user":"sub-1"}')).toBe(true);
  });

  it("copies only what is on the list, with no id of preamp's", async () => {
    const taken = await snapshot();
    const { ranges, covers, photos, places, showWhen } = taken.snapshot;
    expect(showWhen).toBe(false);
    // Both pictures are the same bytes, so one image
    expect(taken.images.size).toBe(1);
    expect(covers).toEqual({ "0": expect.stringMatching(/^[0-9a-f]{16}$/), "1": covers["0"] });
    expect(store.inlined(taken).covers).toEqual({ "0": "data:image/jpeg;base64,anBlZw==", "1": "data:image/jpeg;base64,anBlZw==" });
    expect(photos).toEqual({ Artist: "1" });
    // Only the listed song's, under its published id
    expect(places).toEqual({ "0": "2/2" });
    expect(ranges.all).toStrictEqual({
      totals: { plays: 3, seconds: 600, artists: 1, albums: 1, songs: 1 },
      topArtists: [{ id: "0", name: "Artist", albumId: "0", plays: 3, seconds: 600 }],
      topAlbums: [{ id: "0", name: "Album", artist: "Artist", plays: 3 }],
      topSongs: [{ id: "0", title: "Song", artist: "Artist", albumId: "0", plays: 3 }],
      genres: [{ name: "Rock", plays: 3 }],
    });
  });

  it("goes without the place of a song whose album is gone", async () => {
    preamp.mockImplementation(async (url) => (url.includes("getAlbum") ? failure(70) : answering(answer)(url)));
    expect((await snapshot()).snapshot.places).toEqual({});
  });

  it.each(["getArtists", "getAlbum", "getCoverArt"])("is not taken when %s fails, though preamp says 200", async (endpoint) => {
    preamp.mockImplementation(async (url) => (url.includes(endpoint) ? failure(0) : answering(answer)(url)));
    await expect(snapshot()).rejects.toThrow("internal error");
  });

  it("holds nothing about when unless asked to", async () => {
    expect(JSON.stringify(await snapshot())).not.toMatch(/2026-01-02|byHour|series|bucket/);
    expect((await snapshot(true)).snapshot.ranges.all).toMatchObject({
      bucket: "day",
      series: [{ bucket: "2026-01-02", plays: 3, seconds: 600 }],
      byHour: [3],
    });
  });

  it.each([
    ["that is missing", () => new Response("not found", { status: 404 })],
    ["preamp says is not found", () => failure(70)],
    ["that could run something", () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } })],
    ["too big to keep", () => new Response("x".repeat(100_001), { headers: { "content-type": "image/png" } })],
  ])("goes without a cover %s", async (_, cover) => {
    preamp.mockImplementation(async (url) => (url.includes("getCoverArt") ? cover() : answering(answer)(url)));
    expect((await snapshot()).snapshot.covers).toEqual({});
  });

  it("is not taken from a refusal", async () => {
    preamp.mockResolvedValueOnce(new Response("no", { status: 403 }));
    await expect(snapshot()).rejects.toThrow("403");
    preamp.mockImplementation(async (url) =>
      url.includes("getCoverArt") ? new Response("broken", { status: 500 }) : answering(answer)(url),
    );
    await expect(snapshot()).rejects.toThrow("500");
  });
});

describe("a public page", () => {
  it("has one row per user, under a long unguessable token that a new publish keeps", async () => {
    const first = store.publish(db(), alice, "A", await snapshot());
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const second = store.publish(db(), alice, "B", await snapshot());
    expect(second).toMatchObject({ token: first.token, name: "B" });
    expect(store.listPages(db())).toEqual([{ ...second, userId: "7" }]);
  });

  it("gets a new link after being turned off, and a refresh does not bring it back", async () => {
    const { token } = store.publish(db(), alice, "A", await snapshot());
    store.turnOff(db(), alice.subject);
    expect(store.readPublic(db(), token)).toBeNull();
    expect(store.refresh(db(), alice.subject, token, await snapshot())).toBeNull();
    expect(store.listPages(db())).toEqual([]);
    expect(store.publish(db(), alice, "A", await snapshot()).token).not.toBe(token);
  });

  it("holds still until refreshed", async () => {
    const { token } = store.publish(db(), alice, "A", await snapshot());
    preamp.mockImplementation(answering({ ...answer, totals: { ...answer.totals, plays: 9 } }));
    const plays = () => store.readPublic(db(), token)!.snapshot.ranges.all.totals.plays;
    expect(plays()).toBe(3);
    store.refresh(db(), alice.subject, token, await snapshot());
    expect(plays()).toBe(9);
  });

  it("is not refreshed with a snapshot taken under another choice about when", async () => {
    const page = store.publish(db(), alice, "A", await snapshot());
    expect(page.showWhen).toBe(false);
    expect(store.refresh(db(), alice.subject, page.token, await snapshot(true))).toBeNull();
    expect(JSON.stringify(store.readPublic(db(), page.token))).not.toContain("byHour");
    expect(store.publish(db(), alice, "A", await snapshot(true)).showWhen).toBe(true);
  });

  it("goes when its owner turns out to have a new account", async () => {
    store.publish(db(), alice, "A", await snapshot());
    store.dropStale(db(), alice.subject, alice.id);
    expect(store.pageOf(db(), alice.subject)).not.toBeNull();
    store.dropStale(db(), alice.subject, "8");
    expect(store.pageOf(db(), alice.subject)).toBeNull();
  });

  it("can be removed by token or by user", async () => {
    const { token } = store.publish(db(), alice, "A", await snapshot());
    store.removeByToken(db(), token);
    expect(store.listPages(db())).toEqual([]);
    store.publish(db(), alice, "A", await snapshot());
    store.removeByUser(db(), "7");
    expect(store.listPages(db())).toEqual([]);
  });
});

describe("the display name", () => {
  it("is trimmed, and may be anything printable", () => {
    expect(store.publicName("  Me <3 🎧 ")).toBe("Me <3 🎧");
    expect(store.publicName("é".repeat(40))).toHaveLength(40);
  });

  it.each([undefined, 7, "", "   ", "x".repeat(41), "a\nb", "a\u{202e}b"])("refuses %j", (name) => {
    expect(() => store.publicName(name)).toThrow();
  });
});

