import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { lookupArtist, RateLimited, sameArtist, similarArtists, topAlbums } from "./listenbrainz";
import { USER_AGENT } from "@/lib/musicbrainz";

const fetchMock = vi.fn();

function respond(body: unknown, init: ResponseInit = {}) {
  fetchMock.mockResolvedValueOnce(
    new Response(body === null ? "" : JSON.stringify(body), {
      status: 200,
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers as Record<string, string>) },
    }),
  );
}

const CHALLENGE = "<!DOCTYPE html><title>Verifying your browser</title>";
const challenge = () =>
  fetchMock.mockResolvedValueOnce(new Response(CHALLENGE, { status: 200, headers: { "Content-Type": "text/html" } }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sameArtist", () => {
  it.each([
    ["Beach House", "Beach House"],
    ["Songs: Ohia", "Songs Ohia"],
    ["W.A.S.P.", "W.A.S.P"],
    ["Godspeed You Black Emperor!", "Godspeed You! Black Emperor"],
    ["D’Angelo", "D'Angelo"],
    ["Sigur Rós", "sigur rós"],
    ["Post Malone feat. HARDY", "Post Malone"],
    ["Thelonious Monk with John Coltrane", "Thelonious Monk"],
    ["Freddie Gibbs & Madlib", "Freddie Gibbs"],
    ["MF DOOM feat. Mr. Fantastik", "MF DOOM"],
  ])("accepts %j for %j", (credit, name) => {
    expect(sameArtist(credit, name)).toBe(true);
  });

  it.each([
    ["Candlebox", "Can"],
    ["Wings of Desire", "Wings"],
    ["Totally Enormous Extinct Dinosaurs", "TOTO"],
    ["Other Band", "Beach House"],
    ["Anything", ""],
    ["", "Beach House"],
  ])("rejects %j for %j", (credit, name) => {
    expect(sameArtist(credit, name)).toBe(false);
  });
});

describe("similarArtists", () => {
  it("requests the similar-artists endpoint with the project User-Agent and no token", async () => {
    respond([{ artist_mbid: "x", name: "X", score: 5 }]);
    const out = await similarArtists("abc");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("https://labs.api.listenbrainz.org/similar-artists/json");
    expect(new URL(url).searchParams.get("artist_mbids")).toBe("abc");
    expect(init.headers["User-Agent"]).toBe(USER_AGENT);
    expect(init.headers.Authorization).toBeUndefined();
    expect(out).toEqual([{ artist_mbid: "x", name: "X", score: 5 }]);
  });

  it("returns an empty list for an empty body", async () => {
    respond(null);
    expect(await similarArtists("abc")).toEqual([]);
  });

  it("throws on a non-OK response", async () => {
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 }));
    await expect(similarArtists("abc")).rejects.toThrow("ListenBrainz returned 503");
  });

  it("backs off and retries when answered with a browser check, then succeeds", async () => {
    vi.useFakeTimers();
    challenge();
    respond([{ artist_mbid: "x", name: "X", score: 1 }]);
    const pending = similarArtists("abc");
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await pending).toEqual([{ artist_mbid: "x", name: "X", score: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up with RateLimited after waiting 30s, 60s and 90s", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 4; i++) challenge();
    const pending = similarArtists("abc");
    const outcome = expect(pending).rejects.toBeInstanceOf(RateLimited);
    await vi.advanceTimersByTimeAsync(30_000 + 60_000 + 90_000);
    await outcome;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  const tooMany = () =>
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429, headers: { "X-RateLimit-Reset-In": "7" } }));

  it("waits for the reset on a 429, then retries", async () => {
    vi.useFakeTimers();
    tooMany();
    respond([]);
    const pending = similarArtists("abc");
    await vi.advanceTimersByTimeAsync(7000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up on a persistent 429 after three retries", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 4; i++) tooMany();
    const outcome = expect(similarArtists("abc")).rejects.toBeInstanceOf(RateLimited);
    await vi.advanceTimersByTimeAsync(3 * 8000);
    await outcome;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("puts a timeout on the request", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    respond([]);
    await similarArtists("abc");
    expect(timeout).toHaveBeenCalledWith(30_000);
    expect(fetchMock.mock.calls[0][1].signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });

  it("waits for the rate-limit window to reset when the quota is spent", async () => {
    vi.useFakeTimers();
    respond([], { headers: { "X-RateLimit-Remaining": "1", "X-RateLimit-Reset-In": "7" } });
    let done = false;
    const pending = similarArtists("abc").then(() => (done = true));

    await vi.advanceTimersByTimeAsync(7000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(done).toBe(true);
  });

  it("does not wait while quota remains", async () => {
    vi.useFakeTimers();
    respond([], { headers: { "X-RateLimit-Remaining": "20", "X-RateLimit-Reset-In": "7" } });
    await expect(similarArtists("abc")).resolves.toEqual([]);
  });
});

describe("lookupArtist", () => {
  it("sends the token and returns the MBID when the credit matches", async () => {
    respond({ artist_credit_name: "Beach House", artist_mbids: ["m1", "m2"] });
    const out = await lookupArtist("tok", "Beach House", "Space Song");

    const [url, init] = fetchMock.mock.calls[0];
    const params = new URL(url).searchParams;
    expect(params.get("artist_name")).toBe("Beach House");
    expect(params.get("recording_name")).toBe("Space Song");
    expect(init.headers.Authorization).toBe("Token tok");
    expect(out).toEqual({ mbid: "m1", credit: "Beach House" });
  });

  it("returns null for an empty body", async () => {
    respond(null);
    expect(await lookupArtist("tok", "Nobody", "Nothing")).toBeNull();
  });

  it("returns null when the credit names a different artist", async () => {
    respond({ artist_credit_name: "Candlebox", artist_mbids: ["m1"] });
    expect(await lookupArtist("tok", "Can", "Moonshake")).toBeNull();
  });

  it("returns null when no MBID comes back", async () => {
    respond({ artist_credit_name: "Beach House", artist_mbids: [] });
    expect(await lookupArtist("tok", "Beach House", "Space Song")).toBeNull();
  });

  it("throws when the token is rejected", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await expect(lookupArtist("bad", "Beach House", "Space Song")).rejects.toThrow("401");
  });
});

describe("topAlbums", () => {
  const rg = (id: string, name: string, listens: number, type = "Album", date = "2000-01-02") => ({
    release_group_mbid: id,
    total_listen_count: listens,
    release_group: { name, type, date },
    artist: { huge: "metadata that is dropped" },
  });

  it("sends the token to the popularity endpoint for that artist", async () => {
    respond([]);
    await topAlbums("tok", "artist-mbid");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.listenbrainz.org/1/popularity/top-release-groups-for-artist/artist-mbid");
    expect(init.headers.Authorization).toBe("Token tok");
  });

  it("keeps albums only, most listened first, and trims each to a few fields", async () => {
    respond([rg("s", "A Single", 900, "Single"), rg("b", "Second", 50), rg("a", "First", 100, "Album", "1997-05-21")]);
    expect(await topAlbums("tok", "x")).toEqual([
      { mbid: "a", name: "First", year: "1997", listens: 100 },
      { mbid: "b", name: "Second", year: "2000", listens: 50 },
    ]);
  });

  it("limits the result", async () => {
    respond(Array.from({ length: 9 }, (_, i) => rg(`m${i}`, `Album ${i}`, 100 - i)));
    expect(await topAlbums("tok", "x")).toHaveLength(5);
    respond(Array.from({ length: 9 }, (_, i) => rg(`m${i}`, `Album ${i}`, 100 - i)));
    expect(await topAlbums("tok", "x", 2)).toHaveLength(2);
  });

  it("copes with a missing date", async () => {
    respond([{ release_group_mbid: "a", total_listen_count: 1, release_group: { name: "Undated", type: "Album" } }]);
    expect((await topAlbums("tok", "x"))[0].year).toBe("");
  });

  it("returns an empty list for an empty body", async () => {
    respond(null);
    expect(await topAlbums("tok", "x")).toEqual([]);
  });

  it("fails at once with RateLimited on a browser check, without waiting or retrying", async () => {
    challenge();
    await expect(topAlbums("tok", "x")).rejects.toBeInstanceOf(RateLimited);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails at once with RateLimited on a 429", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    await expect(topAlbums("tok", "x")).rejects.toBeInstanceOf(RateLimited);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws when the token is rejected", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await expect(topAlbums("bad", "x")).rejects.toThrow("401");
  });
});
