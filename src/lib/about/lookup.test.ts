import { afterEach, describe, expect, it, vi } from "vitest";
import { aboutAlbum, artistId } from "./lookup";

const credit = (id: string, name: string) => [{ name, artist: { id, name } }];
const linked = { relations: [{ type: "wikidata", url: { resource: "https://www.wikidata.org/wiki/Q1" } }] };
const wikidata = { entities: { Q1: { sitelinks: { enwiki: { title: "The Band" } } } } };
const wikipedia = { query: { pages: [{ extract: " A band. ", fullurl: "https://en.wikipedia.org/wiki/The_Band" }] } };

/** Answers by the first part of the URL that matches, and records what was asked. */
function serve(answers: Record<string, unknown>) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(decodeURIComponent(url));
    const key = Object.keys(answers).find((k) => url.includes(k));
    return Response.json(key ? answers[key] : {});
  });
  return asked;
}
const articles = { "inc=url-rels": linked, "wikidata.org": wikidata, "wikipedia.org": wikipedia };

afterEach(() => vi.unstubAllGlobals());

describe("artistId", () => {
  it("tells namesakes apart by an album in the library", async () => {
    serve({ "release-group?query": { "release-groups": [{ id: "g", title: "Debut", "artist-credit": credit("right", "The Band") }] } });
    await expect(artistId("The Band", ["Debut"], 0)).resolves.toBe("right");
  });

  it("does not guess between artists of one name", async () => {
    serve({ "artist?query": { artists: [{ id: "a", name: "Twin" }, { id: "b", name: "Twin" }] } });
    await expect(artistId("Twin", [], 0)).resolves.toBeNull();
  });

  it("takes the only artist of the name, comparing names as folder names", async () => {
    serve({ "artist?query": { artists: [{ id: "a", name: "AC/DC" }, { id: "b", name: "Other" }] } });
    await expect(artistId("ACDC", [], 0)).resolves.toBe("a");
  });
});

describe("aboutAlbum", () => {
  it("links elsewhere even without an article, to web addresses only", async () => {
    serve({
      "release-group?query": { "release-groups": [{ id: "g", title: "A", "artist-credit": credit("x", "B") }] },
      "inc=url-rels": { relations: [{ type: "discogs", url: { resource: "https://discogs.com/1" } }, { type: "bandcamp", url: { resource: "javascript:alert(1)" } }] },
    });
    await expect(aboutAlbum("B", "A", { pauseMs: 0 })).resolves.toEqual({
      article: null,
      links: [
        { label: "MusicBrainz", url: "https://musicbrainz.org/release-group/g" },
        { label: "Discogs", url: "https://discogs.com/1" },
      ],
    });
  });

  it("tries again when MusicBrainz is busy", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (++calls < 3 ? new Response("busy", { status: 503 }) : Response.json({})));
    await expect(aboutAlbum("B", "A", { pauseMs: 0 })).resolves.toBeNull();
    expect(calls).toBe(3);
  });

  it("prefers the album to a single of the same name, and ignores other artists", async () => {
    const group = (id: string, type: string, artist: string) => ({ id, title: "Same", "primary-type": type, "artist-credit": credit(id, artist) });
    const asked = serve({ "release-group?query": { "release-groups": [group("other", "Album", "Cover Band"), group("single", "Single", "Us"), group("lp", "Album", "Us")] }, ...articles });
    await aboutAlbum("Us", "Same", { pauseMs: 0 });
    expect(asked[1]).toContain("/release-group/lp?");
  });

  it("is nothing without a match, and fails when a service does", async () => {
    serve({});
    await expect(aboutAlbum("B", "A", { pauseMs: 0 })).resolves.toBeNull();
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await expect(aboutAlbum("B", "A", { pauseMs: 0 })).rejects.toThrow("503");
  });
});
