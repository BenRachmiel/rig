import { describe, it, expect, vi, beforeEach } from "vitest";
import { crawl, mbidOf, REFRESH_MS } from "./crawl";
import { emptyState } from "./store";

vi.mock("./listenbrainz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./listenbrainz")>()),
  lookupArtist: vi.fn(),
  similarArtists: vi.fn(),
}));
import { ListenBrainzError, lookupArtist, RateLimited, similarArtists } from "./listenbrainz";

const lookup = vi.mocked(lookupArtist);
const similar = vi.mocked(similarArtists);
const save = vi.fn(async () => {});
const NOW = 1_000_000_000_000;

const found = (mbid: string) => ({ mbid, credit: "" });
const row = (id: string) => ({ artist_mbid: id, name: id, score: 1 });

beforeEach(() => {
  vi.resetAllMocks();
  save.mockResolvedValue(undefined);
});

describe("mbidOf", () => {
  it("prefers an override, then the cached lookup, else null", () => {
    const s = emptyState();
    s.artists.A = { mbid: "looked-up", at: 0 };
    s.artists.B = { mbid: null, at: 0 };
    s.overrides.A = "by-hand";
    expect(mbidOf(s, "A")).toBe("by-hand");
    expect(mbidOf({ ...s, overrides: {} }, "A")).toBe("looked-up");
    expect(mbidOf(s, "B")).toBeNull();
    expect(mbidOf(s, "unknown")).toBeNull();
  });
});

describe("crawl", () => {
  const known = () => {
    const state = emptyState();
    state.artists = { Hit: { mbid: "hit", at: 0 }, Miss: { mbid: null, at: NOW } };
    state.graph = { hit: [row("x")] };
    state.fetched = { hit: 0 };
    return state;
  };
  const samples = [{ artist: "Hit", title: "t" }, { artist: "Miss", title: "t" }];

  it("fills gaps by looking up only who was not found", async () => {
    lookup.mockResolvedValue(null);
    await crawl(samples, known(), "tok", save, NOW, undefined, "gaps");
    expect(lookup.mock.calls.map(([, artist]) => artist)).toEqual(["Miss"]);
    expect(similar).not.toHaveBeenCalled();
  });

  it("asks for everyone when refreshing all, and forgets no one it cannot find again", async () => {
    lookup.mockResolvedValue(null);
    similar.mockResolvedValue([]);
    const state = known();
    await crawl(samples, state, "tok", save, NOW, undefined, "all");
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(similar).toHaveBeenCalledWith("hit");
    expect(state.artists.Hit).toEqual({ mbid: "hit", at: NOW });
  });

  it("resolves each artist by its sample track, then fetches its similar artists", async () => {
    lookup.mockResolvedValueOnce(found("m1")).mockResolvedValueOnce(found("m2"));
    similar.mockResolvedValue([row("x")]);
    const state = emptyState();

    const result = await crawl(
      [{ artist: "A", title: "Song A" }, { artist: "B", title: "Song B" }],
      state, "tok", save, NOW,
    );

    expect(lookup).toHaveBeenCalledWith("tok", "A", "Song A");
    expect(lookup).toHaveBeenCalledWith("tok", "B", "Song B");
    expect(state.artists.A).toEqual({ mbid: "m1", at: NOW });
    expect(state.graph).toEqual({ m1: [row("x")], m2: [row("x")] });
    expect(state.fetched).toEqual({ m1: NOW, m2: NOW });
    expect(result).toEqual({ resolved: 2, fetched: 2, unresolved: [], failed: [] });
  });

  it("records the library's artist folders, including ones it cannot look up", async () => {
    const state = emptyState();
    await crawl([{ artist: "A", title: null }, { artist: "B", title: null }], state, "tok", save, NOW);
    expect(state.library).toEqual(["A", "B"]);
  });

  it("saves after every network call", async () => {
    lookup.mockResolvedValue(found("m1"));
    similar.mockResolvedValue([]);
    await crawl([{ artist: "A", title: "t" }], emptyState(), "tok", save, NOW);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("uses an override without a lookup", async () => {
    similar.mockResolvedValue([]);
    const state = emptyState();
    state.overrides.Anri = "by-hand";

    await crawl([{ artist: "Anri", title: "Cat's Eye" }], state, "tok", save, NOW);

    expect(lookup).not.toHaveBeenCalled();
    expect(similar).toHaveBeenCalledWith("by-hand");
  });

  it("records a miss and reports the artist as unresolved", async () => {
    lookup.mockResolvedValue(null);
    const state = emptyState();

    const result = await crawl([{ artist: "Obscure", title: "t" }], state, "tok", save, NOW);

    expect(state.artists.Obscure).toEqual({ mbid: null, at: NOW });
    expect(similar).not.toHaveBeenCalled();
    expect(result.unresolved).toEqual(["Obscure"]);
  });

  it("reports a folder with no audio as unresolved without a lookup", async () => {
    const result = await crawl([{ artist: "Empty", title: null }], emptyState(), "tok", save, NOW);
    expect(lookup).not.toHaveBeenCalled();
    expect(result).toEqual({ resolved: 0, fetched: 0, unresolved: ["Empty"], failed: [] });
  });

  it("does not repeat work that is still fresh, misses included", async () => {
    const state = emptyState();
    state.artists.Hit = { mbid: "m1", at: NOW - 1000 };
    state.artists.Miss = { mbid: null, at: NOW - 1000 };
    state.fetched.m1 = NOW - 1000;

    const result = await crawl(
      [{ artist: "Hit", title: "t" }, { artist: "Miss", title: "t" }],
      state, "tok", save, NOW,
    );

    expect(lookup).not.toHaveBeenCalled();
    expect(similar).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(result).toEqual({ resolved: 0, fetched: 0, unresolved: ["Miss"], failed: [] });
  });

  it("looks up a stale miss and refetches a stale list", async () => {
    lookup.mockResolvedValue(found("m9"));
    similar.mockResolvedValue([row("y")]);
    const state = emptyState();
    state.artists.Late = { mbid: null, at: NOW - REFRESH_MS - 1 };
    state.artists.Old = { mbid: "m1", at: NOW };
    state.fetched.m1 = NOW - REFRESH_MS - 1;

    await crawl([{ artist: "Late", title: "t" }, { artist: "Old", title: "t" }], state, "tok", save, NOW);

    expect(state.artists.Late.mbid).toBe("m9");
    expect(similar).toHaveBeenCalledWith("m1");
    expect(similar).toHaveBeenCalledWith("m9");
    expect(state.fetched.m1).toBe(NOW);
  });

  it("fetches a shared MBID once", async () => {
    lookup.mockResolvedValue(found("same"));
    similar.mockResolvedValue([]);
    await crawl(
      [{ artist: "Songs Ohia", title: "a" }, { artist: "Magnolia Electric Co.", title: "b" }],
      emptyState(), "tok", save, NOW,
    );
    expect(similar).toHaveBeenCalledTimes(1);
  });

  it("records a 4xx for one artist and carries on, leaving it to be retried", async () => {
    lookup.mockRejectedValueOnce(new ListenBrainzError(400)).mockResolvedValueOnce(found("m2"));
    const state = emptyState();

    const result = await crawl([{ artist: "A", title: "t" }, { artist: "B", title: "t" }], state, "tok", save, NOW);

    expect(result.failed).toEqual([{ artist: "A", error: "ListenBrainz returned 400" }]);
    expect(result.unresolved).toEqual(["A"]);
    expect(state.artists.A).toBeUndefined();
    expect(state.artists.B.mbid).toBe("m2");
  });

  it("records a 4xx on one similar-artist list and fetches the rest", async () => {
    similar.mockRejectedValueOnce(new ListenBrainzError(404)).mockResolvedValueOnce([row("x")]);
    const state = emptyState();
    state.overrides = { A: "bad", B: "good" };

    const result = await crawl([{ artist: "A", title: "t" }, { artist: "B", title: "t" }], state, "tok", save, NOW);

    expect(result).toMatchObject({ fetched: 1, failed: [{ artist: "A", error: "ListenBrainz returned 404" }] });
    expect(state.fetched).toEqual({ good: NOW });
  });

  it.each([new ListenBrainzError(401), new ListenBrainzError(403), new RateLimited()])(
    "aborts on %s",
    async (error) => {
      lookup.mockRejectedValue(error);
      await expect(crawl([{ artist: "A", title: "t" }], emptyState(), "tok", save, NOW)).rejects.toBe(error);
    },
  );

  it("keeps earlier progress and propagates the error when a request fails", async () => {
    lookup.mockResolvedValueOnce(found("m1")).mockRejectedValueOnce(new Error("ListenBrainz returned 503"));
    const state = emptyState();

    await expect(
      crawl([{ artist: "A", title: "t" }, { artist: "B", title: "t" }], state, "tok", save, NOW),
    ).rejects.toThrow("503");

    expect(state.artists.A.mbid).toBe("m1");
    expect(state.artists.B).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
