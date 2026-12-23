import { describe, it, expect, vi, beforeEach } from "vitest";
import { escapeLucene, buildReleaseSearchUrl, buildArtistSearchUrl, fetchMusicBrainz } from "./musicbrainz";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("escapeLucene", () => {
  it("escapes all Lucene special characters", () => {
    const specials = '+-&|!(){}[]^"~*?:\\/';
    const escaped = escapeLucene(specials);
    for (const ch of specials) {
      expect(escaped).toContain(`\\${ch}`);
    }
  });

  it("returns empty string unchanged", () => {
    expect(escapeLucene("")).toBe("");
  });

  it("passes through clean string unchanged", () => {
    expect(escapeLucene("Pink Floyd")).toBe("Pink Floyd");
  });

  it("escapes mixed content", () => {
    expect(escapeLucene("AC/DC (Live)")).toBe("AC\\/DC \\(Live\\)");
  });
});

describe("buildArtistSearchUrl", () => {
  it("searches the name as plain text, so aliases and native-script names are found", () => {
    const url = buildArtistSearchUrl("Tatsuro Yamashita", 5);
    expect(url).toContain("musicbrainz.org/ws/2/artist?");
    expect(new URL(url).searchParams.get("query")).toBe("Tatsuro Yamashita");
    expect(url).toContain("fmt=json");
    expect(url).toContain("limit=5");
  });

  it("escapes special characters", () => {
    const query = new URL(buildArtistSearchUrl("S.Kiyotaka & Omega Tribe", 5)).searchParams.get("query");
    expect(query).toBe("S.Kiyotaka \\& Omega Tribe");
  });
});

describe("buildReleaseSearchUrl", () => {
  it("builds correct URL with escaped query", () => {
    const url = buildReleaseSearchUrl("Pink Floyd", "The Wall", 5);
    expect(url).toContain("musicbrainz.org/ws/2/release");
    expect(url).toContain("fmt=json");
    expect(url).toContain("limit=5");
    expect(url).toContain(encodeURIComponent('release:"The Wall" AND artist:"Pink Floyd"'));
  });

  it("keeps a quote or backslash from ending the phrase", () => {
    const query = new URL(buildReleaseSearchUrl("A\\", 'The "Best" Of', 1)).searchParams.get("query");
    expect(query).toBe('release:"The \\"Best\\" Of" AND artist:"A\\\\"');
  });

  it("respects limit parameter", () => {
    const url = buildReleaseSearchUrl("Artist", "Album", 1);
    expect(url).toContain("limit=1");
  });

  it("escapes special characters in artist and album", () => {
    const url = buildReleaseSearchUrl("AC/DC", "Back (In) Black", 5);
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain("AC\\/DC");
    expect(decoded).toContain("Back \\(In\\) Black");
  });
});

describe("fetchMusicBrainz", () => {
  it("returns parsed JSON on success", async () => {
    const payload = { releases: [{ id: "abc" }] };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(payload), { status: 200 }),
      ),
    );

    const result = await fetchMusicBrainz("https://musicbrainz.org/ws/2/release?query=test");
    expect(result).toEqual(payload);
  });

  it("throws on non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Rate limited", { status: 503 })),
    );

    await expect(
      fetchMusicBrainz("https://musicbrainz.org/ws/2/release?query=test"),
    ).rejects.toThrow("MusicBrainz returned 503");
  });

  it("puts a timeout on the request", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const mockFetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", mockFetch);

    await fetchMusicBrainz("https://example.com");
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(mockFetch.mock.calls[0][1].signal).toBe(timeout.mock.results[0].value);
  });

  it("sends correct headers", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response("{}", { status: 200 }),
    );
    vi.stubGlobal("fetch", mockFetch);

    await fetchMusicBrainz("https://example.com");
    const headers = mockFetch.mock.calls[0][1].headers;
    expect(headers["User-Agent"]).toContain("rig");
    expect(headers["Accept"]).toBe("application/json");
  });
});
