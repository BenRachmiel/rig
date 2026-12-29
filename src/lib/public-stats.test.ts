import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-share-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));

const { closeDb, db } = await import("@/lib/db");
const store = await import("@/lib/public-stats");
const { escapeHtml, publicPage } = await import("@/lib/public-page");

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

const preamp = vi.fn(async () => Response.json(answer));
beforeEach(() => {
  preamp.mockReset();
  preamp.mockImplementation(async () => Response.json(answer));
  vi.stubGlobal("fetch", preamp);
  db().exec("DELETE FROM public_stats");
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

const snapshot = () => store.takeSnapshot({ "remote-user": "sub-1" });
const alice = { subject: "sub-1", id: "7" };

describe("a snapshot", () => {
  it("asks preamp for the caller's own stats, naming no user", async () => {
    await snapshot();
    const calls = preamp.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url]) => url)).toEqual(
      ["30d", "1y", "all"].map((r) => `http://preamp:4534/admin/listening?range=${r}`),
    );
    expect(calls[0][1].headers).toEqual({ "remote-user": "sub-1" });
  });

  it("copies only what is on the list", async () => {
    expect((await snapshot()).all).toEqual({
      plays: 3,
      seconds: 600,
      artists: [{ name: "Artist", plays: 3 }],
      albums: [{ name: "Album", artist: "Artist", plays: 3 }],
      tracks: [{ name: "Song", artist: "Artist", plays: 3 }],
      genres: [{ name: "Rock", plays: 3 }],
    });
  });

  it("is not taken from a refusal", async () => {
    preamp.mockResolvedValueOnce(new Response("no", { status: 403 }));
    await expect(snapshot()).rejects.toThrow("403");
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
    expect(store.refresh(db(), alice.subject, await snapshot())).toBeNull();
    expect(store.listPages(db())).toEqual([]);
    expect(store.publish(db(), alice, "A", await snapshot()).token).not.toBe(token);
  });

  it("holds still until refreshed", async () => {
    const { token } = store.publish(db(), alice, "A", await snapshot());
    preamp.mockImplementation(async () => Response.json({ ...answer, totals: { ...answer.totals, plays: 9 } }));
    expect(store.readPublic(db(), token)!.snapshot.all.plays).toBe(3);
    store.refresh(db(), alice.subject, await snapshot());
    expect(store.readPublic(db(), token)!.snapshot.all.plays).toBe(9);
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

describe("the page's HTML", () => {
  const evil = `"><script>alert(1)</script><img src=x onerror='y'>&`;
  const range = {
    plays: 1,
    seconds: 60,
    artists: [{ name: evil, plays: 1 }],
    albums: [{ name: evil, artist: evil, plays: 1 }],
    tracks: [{ name: evil, artist: evil, plays: 1 }],
    genres: [{ name: evil, plays: 1 }],
  };
  const page = { name: evil, asOf: "2026-03-04", snapshot: { "30d": range, "1y": range, all: range } };

  it("escapes every value", () => {
    const html = publicPage(page, "30d");
    expect(html).not.toMatch(/<script|<img|onerror='/);
    // The name in title and heading, six list values, and each of the four names again as a tooltip
    expect(html.split(escapeHtml(evil))).toHaveLength(2 + 6 + 4 + 1);
  });

  it("says when it is from, and keeps the theme across range links", () => {
    const html = publicPage(page, "1y", "dark");
    expect(html).toContain("as of Mar 4, 2026");
    expect(html).toContain('<a href="?range=1y&amp;theme=dark" aria-current="page">12 months</a>');
    expect(html).not.toContain("prefers-color-scheme");
    expect(publicPage(page, "all")).toContain("prefers-color-scheme");
  });
});
