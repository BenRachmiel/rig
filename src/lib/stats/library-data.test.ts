import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPlayCounts, loadSongs, SONG_PAGE } from "./library-data";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const page = (n: number) => json({ "subsonic-response": { status: "ok", searchResult3: { song: Array.from({ length: n }, (_, i) => ({ id: `${i}` })) } } });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("loadSongs", () => {
  it("reads pages until a short one", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(page(SONG_PAGE)).mockResolvedValueOnce(page(3));
    vi.stubGlobal("fetch", fetchMock);

    expect(await loadSongs()).toHaveLength(SONG_PAGE + 3);
    expect(fetchMock.mock.calls[1][0]).toContain(`songOffset=${SONG_PAGE}`);
  });

  it("fails on a Subsonic error, which arrives as HTTP 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ "subsonic-response": { status: "failed", error: { message: "nope" } } })));
    await expect(loadSongs()).rejects.toThrow("nope");
  });
});

describe("loadPlayCounts", () => {
  it("sends local days as instants, the last day included", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ counts: [{ songId: "s1", plays: 2 }] }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await loadPlayCounts("2026-03-01", "2026-03-31", "all")).toEqual(new Map([["s1", 2]]));
    const sent = new URL(fetchMock.mock.calls[0][0], "http://rig").searchParams;
    expect(sent.get("from")).toBe(new Date(2026, 2, 1).toISOString());
    expect(sent.get("to")).toBe(new Date(2026, 3, 1).toISOString());
    expect(sent.get("user")).toBe("all");
  });

  it("leaves open ends and the default user out", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ counts: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await loadPlayCounts("", "");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/preamp/playcounts?");
  });
});
