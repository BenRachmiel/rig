import { describe, it, expect, vi, beforeEach } from "vitest";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("searchLibrary", () => {
  it("constructs search3 URL with correct params", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            "subsonic-response": {
              status: "ok",
              searchResult3: {
                artist: [{ id: "ar1", name: "Radiohead", albumCount: 9 }],
                album: [],
                song: [],
              },
            },
          }),
      }),
    );

    const { searchLibrary } = await import("./library-api");
    const result = await searchLibrary("radiohead");

    expect(fetch).toHaveBeenCalledOnce();
    const url = (fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(url).toContain("/api/reverb/search3?");
    expect(url).toContain("query=radiohead");
    expect(url).toContain("artistCount=10");
    expect(url).toContain("albumCount=10");
    expect(url).toContain("songCount=20");
    expect(result.artists).toHaveLength(1);
    expect(result.artists[0].name).toBe("Radiohead");
  });

  it("returns empty arrays when searchResult3 is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            "subsonic-response": { status: "ok" },
          }),
      }),
    );

    const { searchLibrary } = await import("./library-api");
    const result = await searchLibrary("nonexistent");

    expect(result.artists).toHaveLength(0);
    expect(result.albums).toHaveLength(0);
    expect(result.songs).toHaveLength(0);
  });

  it("throws on non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve("Internal Server Error"),
      }),
    );

    const { searchLibrary } = await import("./library-api");
    await expect(searchLibrary("test")).rejects.toThrow("500");
  });

  it("throws when preamp reports a failure with HTTP 200", async () => {
    const failed = { "subsonic-response": { status: "failed", error: { code: 0, message: "internal error" } } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(failed)));
    const { searchLibrary, findAlbumId } = await import("./library-api");
    await expect(searchLibrary("test")).rejects.toThrow("internal error");
    await expect(findAlbumId("A", "B")).rejects.toThrow("internal error");
  });

  it("encodes special characters in query", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            "subsonic-response": { status: "ok", searchResult3: {} },
          }),
      }),
    );

    const { searchLibrary } = await import("./library-api");
    await searchLibrary("AC/DC & friends");

    const url = (fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(url).not.toContain("AC/DC & friends");
    expect(url).toContain("query=AC");
  });
});

describe("entryExists", () => {
  const status = (code: number) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: code })));

  it("is false only when the path is not found", async () => {
    const { entryExists } = await import("./library-api");
    status(404);
    expect(await entryExists("A/B")).toBe(false);
    status(200);
    expect(await entryExists("A/B")).toBe(true);
    status(400); // exists, but is a file
    expect(await entryExists("A/B")).toBe(true);
  });

  it("throws when it cannot tell", async () => {
    const { entryExists } = await import("./library-api");
    status(500);
    await expect(entryExists("A/B")).rejects.toThrow("500");
  });
});

describe("retagAndMove", () => {
  /** Records writes and moves; `taken` are the paths that already exist. */
  function fakeLibrary(...taken: string[]) {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/browse")) {
        const path = new URL(url, "http://rig").searchParams.get("path")!;
        return new Response("{}", { status: taken.includes(path) ? 200 : 404 });
      }
      const body = JSON.parse(init!.body as string);
      calls.push(body.file ? `tag ${body.file}` : `move ${body.from} > ${body.to}`);
      return Response.json({ ok: true });
    }));
    return calls;
  }
  const song = (from: string, to: string) => ({ from, to, files: [from] });

  it("retags then moves", async () => {
    const { retagAndMove } = await import("./library-api");
    const calls = fakeLibrary();
    await retagAndMove([song("A/x.mp3", "B/x.mp3")], { artist: "B" });
    expect(calls).toEqual(["tag A/x.mp3", "move A/x.mp3 > B/x.mp3"]);
  });

  it("only retags when the folder name does not change", async () => {
    const { retagAndMove } = await import("./library-api");
    const calls = fakeLibrary("AC_DC/Album");
    await retagAndMove(
      [{ from: "AC_DC/Album", to: "AC_DC/Album", files: ["AC_DC/Album/x.mp3"] }],
      { artist: "AC/DC" },
    );
    expect(calls).toEqual(["tag AC_DC/Album/x.mp3"]);
  });

  it("writes nothing if any destination is taken", async () => {
    const { retagAndMove } = await import("./library-api");
    const calls = fakeLibrary("B/y.mp3");
    await expect(
      retagAndMove([song("A/x.mp3", "B/x.mp3"), song("A/y.mp3", "B/y.mp3")], { artist: "B" }),
    ).rejects.toThrow("B/y.mp3");
    expect(calls).toEqual([]);
  });

  it("writes nothing if a file to retag is not an MP3", async () => {
    const { retagAndMove } = await import("./library-api");
    const calls = fakeLibrary();
    await expect(
      retagAndMove([song("A/x.mp3", "B/x.mp3"), song("A/y.flac", "B/y.flac")], { artist: "B" }),
    ).rejects.toThrow("MP3");
    expect(calls).toEqual([]);
  });

  it("writes nothing if two sources share a destination", async () => {
    const { retagAndMove } = await import("./library-api");
    const calls = fakeLibrary();
    await expect(
      retagAndMove([song("A/x.mp3", "C/x.mp3"), song("B/x.mp3", "C/x.mp3")], { artist: "C" }),
    ).rejects.toThrow("C/x.mp3");
    expect(calls).toEqual([]);
  });
});
