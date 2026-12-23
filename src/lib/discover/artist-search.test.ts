import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { searchArtists } from "./artist-search";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const reply = (body: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

describe("searchArtists", () => {
  it("maps MusicBrainz artists to candidates, keeping the order", async () => {
    reply({
      artists: [
        { id: "m1", name: "Anri", type: "Person", country: "JP", disambiguation: "Japanese singer", "life-span": { begin: "1961-10-14" } },
        { id: "m2", name: "Anri" },
      ],
    });
    expect(await searchArtists("Anri")).toEqual([
      { mbid: "m1", name: "Anri", disambiguation: "Japanese singer", type: "Person", country: "JP", begin: "1961" },
      { mbid: "m2", name: "Anri", disambiguation: "", type: "", country: "", begin: "" },
    ]);
  });

  it("asks MusicBrainz for the name as plain text, with the project User-Agent", async () => {
    reply({ artists: [] });
    await searchArtists("Taeko Onuki");
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url).searchParams.get("query")).toBe("Taeko Onuki");
    expect(init.headers["User-Agent"]).toContain("github.com/BenRachmiel/rig");
  });

  it("returns an empty list when nothing matches", async () => {
    reply({ artists: [] });
    expect(await searchArtists("Nobody")).toEqual([]);
    reply({});
    expect(await searchArtists("Nobody")).toEqual([]);
  });

  it("tries again while MusicBrainz is busy, then returns the result", async () => {
    vi.useFakeTimers();
    reply({}, 503);
    reply({}, 504);
    reply({ artists: [{ id: "m1", name: "Anri" }] });
    const pending = searchArtists("Anri");
    await vi.advanceTimersByTimeAsync(1000 + 2000);
    expect((await pending).map((c) => c.mbid)).toEqual(["m1"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after three busy answers and says why", async () => {
    vi.useFakeTimers();
    reply({}, 503);
    reply({}, 503);
    reply({}, 503);
    const outcome = expect(searchArtists("Anri")).rejects.toThrow("MusicBrainz returned 503");
    await vi.advanceTimersByTimeAsync(1000 + 2000);
    await outcome;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry an answer that retrying cannot fix", async () => {
    reply({}, 400);
    await expect(searchArtists("Anri")).rejects.toThrow("MusicBrainz returned 400");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
