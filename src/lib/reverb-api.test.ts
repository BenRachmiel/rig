import { describe, it, expect, vi, beforeEach } from "vitest";
import { reverbApi } from "./reverb-api";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("reverbApi", () => {
  describe("getRandomSongs", () => {
    it("parses nested Subsonic response and filters short songs", async () => {
      const songs = [
        { id: "1", title: "Long", duration: 200 },
        { id: "2", title: "Short", duration: 30 },
        { id: "3", title: "Medium", duration: 46 },
      ];

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": {
                status: "ok",
                randomSongs: { song: songs },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getRandomSongs(20);
      expect(result).toHaveLength(2);
      expect(result[0].id).toBe("1");
      expect(result[1].id).toBe("3");
    });

    it("returns empty array when no songs", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": {
                status: "ok",
                randomSongs: { song: undefined },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getRandomSongs();
      expect(result).toEqual([]);
    });

    it("throws on non-ok response", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("Server Error", { status: 500 })),
      );

      await expect(reverbApi.getRandomSongs()).rejects.toThrow("500");
    });
  });

  describe("getAlbum", () => {
    it("parses album response", async () => {
      const album = { id: "a1", name: "Test Album", artist: "Test Artist", song: [] };

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": { status: "ok", album },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getAlbum("a1");
      expect(result.name).toBe("Test Album");
    });
  });

  describe("URL builders", () => {
    it("streamUrl returns correct path", () => {
      expect(reverbApi.streamUrl("123")).toBe("/api/reverb/stream?id=123");
    });

    it("streamUrl encodes special characters", () => {
      expect(reverbApi.streamUrl("a b&c")).toBe("/api/reverb/stream?id=a%20b%26c");
    });

    it("coverArtUrl returns correct path with default size", () => {
      expect(reverbApi.coverArtUrl("art1")).toBe("/api/reverb/getCoverArt?id=art1&size=256");
    });

    it("coverArtUrl accepts custom size", () => {
      expect(reverbApi.coverArtUrl("art1", 512)).toBe("/api/reverb/getCoverArt?id=art1&size=512");
    });
  });

  describe("getLyrics", () => {
    it("returns structured lyrics for a song", async () => {
      const lyrics = [
        { lang: "eng", synced: true, line: [{ start: 0, value: "Hello" }] },
      ];
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": {
                status: "ok",
                lyricsList: { structuredLyrics: lyrics },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getLyrics("song-1");
      expect(result).toEqual(lyrics);
    });

    it("returns empty array when no lyrics", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": { status: "ok", lyricsList: {} },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getLyrics("song-1");
      expect(result).toEqual([]);
    });
  });

  describe("scrobble", () => {
    it("submits a play with its start time", async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      await reverbApi.scrobble("song-1", 1_700_000_000_000);
      const url = fetchMock.mock.calls[0][0] as string;
      expect(url).toContain("/scrobble?");
      expect(url).toContain("id=song-1");
      expect(url).toContain("time=1700000000000");
      expect(url).toContain("submission=true");
    });

    it("throws on non-ok response", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 500 })));
      await expect(reverbApi.scrobble("song-1", 1)).rejects.toThrow("500");
    });
  });

  describe("star/unstar", () => {
    it("calls star endpoint", async () => {
      const mockFetch = vi.fn().mockResolvedValue(Response.json({ "subsonic-response": { status: "ok" } }));
      vi.stubGlobal("fetch", mockFetch);

      await reverbApi.star("song-1");
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/star?id=song-1"),
      );
    });

    it("star throws on non-ok response", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 })),
      );

      await expect(reverbApi.star("song-1")).rejects.toThrow("401");
    });

    it("throws when preamp reports a failure with HTTP 200", async () => {
      const failed = { "subsonic-response": { status: "failed", error: { code: 70, message: "song not found" } } };
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(failed)));

      await expect(reverbApi.star("song-1")).rejects.toThrow("song not found");
    });

    it("calls unstar endpoint", async () => {
      const mockFetch = vi.fn().mockResolvedValue(Response.json({ "subsonic-response": { status: "ok" } }));
      vi.stubGlobal("fetch", mockFetch);

      await reverbApi.unstar("song-1");
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/unstar?id=song-1"),
      );
    });

    it("unstar throws on non-ok response", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 })),
      );

      await expect(reverbApi.unstar("song-1")).rejects.toThrow("404");
    });
  });

  describe("setRating", () => {
    it("calls setRating with song ID and rating", async () => {
      const mockFetch = vi.fn().mockResolvedValue(Response.json({ "subsonic-response": { status: "ok" } }));
      vi.stubGlobal("fetch", mockFetch);

      await reverbApi.setRating("song-1", 4);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/setRating?id=song-1&rating=4"),
      );
    });

    it("setRating throws on non-ok response", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response("Server Error", { status: 500 })),
      );

      await expect(reverbApi.setRating("song-1", 3)).rejects.toThrow("500");
    });
  });

  describe("getStarred", () => {
    it("returns starred songs", async () => {
      const songs = [{ id: "s1", title: "Song 1" }];
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": { status: "ok", starred2: { song: songs } },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getStarred();
      expect(result).toEqual(songs);
    });

    it("returns empty array when nothing starred", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": { status: "ok", starred2: {} },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.getStarred();
      expect(result).toEqual([]);
    });
  });

  describe("findAlbum", () => {
    const artists = (...list: { id: string; name: string }[]) => ({ artists: { index: [{ name: "A", artist: list }] } });
    const albums = (...list: { id: string; name: string }[]) => ({ artist: { album: list } });

    /** Answers each call with the next body, and records the paths asked for. */
    function stubSubsonic(...bodies: object[]) {
      const fetchMock = vi.fn();
      for (const body of bodies) {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ "subsonic-response": { status: "ok", ...body } })));
      }
      vi.stubGlobal("fetch", fetchMock);
      return () => fetchMock.mock.calls.map(([url]) => url);
    }

    it("browses from artist to album by id", async () => {
      const full = { id: "al1", name: "U", song: [] };
      const paths = stubSubsonic(
        artists({ id: "ar1", name: "underscores" }),
        albums({ id: "al0", name: "Wallsocket" }, { id: "al1", name: "U" }),
        { album: full },
      );

      expect(await reverbApi.findAlbum("underscores", "U")).toEqual(full);
      expect(paths()).toEqual(["/api/reverb/getArtists", "/api/reverb/getArtist?id=ar1", "/api/reverb/getAlbum?id=al1"]);
    });

    it("prefers the name in the same case", async () => {
      const paths = stubSubsonic(
        artists({ id: "ar1", name: "ABBA" }, { id: "ar2", name: "Abba" }),
        albums({ id: "al1", name: "gold" }, { id: "al2", name: "Gold" }),
        { album: {} },
      );

      await reverbApi.findAlbum("Abba", "Gold");
      expect(paths().slice(1)).toEqual(["/api/reverb/getArtist?id=ar2", "/api/reverb/getAlbum?id=al2"]);
    });

    it("ignores case when there is no exact match", async () => {
      const paths = stubSubsonic(artists({ id: "ar1", name: "ABBA" }), albums({ id: "al1", name: "Gold" }), { album: {} });

      await reverbApi.findAlbum("abba", "gold");
      expect(paths()).toHaveLength(3);
    });

    it("returns null for an unknown artist", async () => {
      const paths = stubSubsonic(artists({ id: "ar1", name: "Someone Else" }));

      expect(await reverbApi.findAlbum("Artist", "Album")).toBeNull();
      expect(paths()).toHaveLength(1);
    });

    it("returns null when the artist has no album of that name", async () => {
      const paths = stubSubsonic(artists({ id: "ar1", name: "Artist" }), albums({ id: "al1", name: "Album (Deluxe)" }));

      expect(await reverbApi.findAlbum("Artist", "Album")).toBeNull();
      expect(paths()).toHaveLength(2);
    });

    it("returns null for an empty library", async () => {
      stubSubsonic({ artists: {} });

      expect(await reverbApi.findAlbum("Artist", "Album")).toBeNull();
    });
  });
});
