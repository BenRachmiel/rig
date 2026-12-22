import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { lookupArtist, sameArtist, similarArtists } from "./listenbrainz";
import { USER_AGENT } from "@/lib/musicbrainz";

const fetchMock = vi.fn();

function respond(body: unknown, init: ResponseInit = {}) {
  fetchMock.mockResolvedValueOnce(
    new Response(body === null ? "" : JSON.stringify(body), { status: 200, ...init }),
  );
}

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

  it("throws on a body that is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    await expect(similarArtists("abc")).rejects.toThrow(SyntaxError);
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
