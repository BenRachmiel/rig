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

  describe("searchAlbum", () => {
    it("finds album by artist and name match", async () => {
      const album = { id: "a1", name: "Album", artist: "Artist" };
      const fullAlbum = { ...album, song: [], songCount: 0 };
      const searchFetch = vi.fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              "subsonic-response": {
                status: "ok",
                searchResult3: { album: [album] },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              "subsonic-response": { status: "ok", album: fullAlbum },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        );
      vi.stubGlobal("fetch", searchFetch);

      const result = await reverbApi.searchAlbum("Artist", "Album");
      expect(result).toEqual(fullAlbum);
    });

    it("does not return an unrelated album when nothing matches the name", async () => {
      const searchFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            "subsonic-response": {
              status: "ok",
              searchResult3: { album: [{ id: "a2", name: "Album (Deluxe)", artist: "Artist" }] },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", searchFetch);

      expect(await reverbApi.searchAlbum("Artist", "Album")).toBeNull();
      expect(searchFetch).toHaveBeenCalledTimes(1);
    });

    it("does not play another artist's album of the same name", async () => {
      const searchFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            "subsonic-response": {
              status: "ok",
              searchResult3: { album: [{ id: "a3", name: "Album", artist: "Someone Else" }] },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", searchFetch);

      expect(await reverbApi.searchAlbum("Artist", "Album")).toBeNull();
      expect(searchFetch).toHaveBeenCalledTimes(1);
    });

    it("returns null when no results", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              "subsonic-response": {
                status: "ok",
                searchResult3: { album: [] },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        ),
      );

      const result = await reverbApi.searchAlbum("Artist", "Album");
      expect(result).toBeNull();
    });
  });
});
