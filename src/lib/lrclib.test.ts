import { afterEach, describe, expect, it, vi } from "vitest";
import { findLyrics, lyricsById, trackOfLink } from "./lrclib";

afterEach(() => vi.unstubAllGlobals());

const song = { artist: "Tom Petty and the Heartbreakers", title: "Refugee", album: "Torpedoes", sec: 202 };
const entry = (over: object = {}) => ({
  trackName: "Refugee", artistName: "Tom Petty", duration: 203, instrumental: false,
  plainLyrics: "We got", syncedLyrics: "[00:10.00] We got\n", ...over,
});
function serve(exact: object | null, search: object[] = []) {
  const fetch = vi.fn(async (url: string) => {
    if (url.includes("/search?")) return Response.json(search);
    return exact ? Response.json(exact) : new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("findLyrics", () => {
  it("takes synced lyrics from the exact match, without searching", async () => {
    const fetch = serve(entry());
    expect(await findLyrics(song)).toEqual({ state: "synced", text: "[00:10.00] We got" });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("looks for a timed version elsewhere before settling for plain text", async () => {
    serve(entry({ syncedLyrics: null }), [entry()]);
    expect((await findLyrics(song)).state).toBe("synced");
    serve(entry({ syncedLyrics: null }));
    expect(await findLyrics(song)).toEqual({ state: "plain", text: "We got" });
  });

  it("refuses other songs, other artists, other lengths and times past the end", async () => {
    serve(null, [
      entry({ trackName: "Refugee (Live)" }), entry({ artistName: "Melissa Etheridge" }), entry({ duration: 240 }),
      entry({ plainLyrics: null, syncedLyrics: "[04:00.00] too late" }),
    ]);
    expect(await findLyrics(song)).toEqual({ state: "missing", text: "" });
  });

  it("knows an instrumental from a gap", async () => {
    serve(entry({ instrumental: true, plainLyrics: null, syncedLyrics: null }));
    expect(await findLyrics(song)).toEqual({ state: "instrumental", text: "[Instrumental]" });
  });

  it("does not pass an outage off as no lyrics", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(findLyrics(song)).rejects.toThrow("503");
  });
});

describe("a track picked by its link", () => {
  it("is told from other links", () => {
    for (const link of ["https://lrclib.net/tracks/92", " lrclib.net/tracks/92/ ", "https://lrclib.net/api/get/92?x=1"]) {
      expect(trackOfLink(link)).toBe("92");
    }
    for (const link of ["", "92", "https://lrclib.net/search/92", "https://lrclib.net.evil.com/tracks/92", "https://evil.com/lrclib.net/tracks/92"]) {
      expect(trackOfLink(link)).toBeNull();
    }
  });

  it("is taken as it is, with what it says it is", async () => {
    const fetch = serve(entry({ trackName: "Refugee (Live)", duration: 300.4 }));
    expect(await lyricsById("92")).toEqual({
      state: "synced", text: "[00:10.00] We got", title: "Refugee (Live)", artist: "Tom Petty", sec: 300,
    });
    expect(fetch.mock.calls[0][0]).toContain("/api/get/92");
  });

  it("may have no lyrics, or not exist", async () => {
    serve(entry({ plainLyrics: null, syncedLyrics: null }));
    expect(await lyricsById("92")).toMatchObject({ state: "missing", text: "" });
    serve(null);
    expect(await lyricsById("92")).toBeNull();
  });
});
