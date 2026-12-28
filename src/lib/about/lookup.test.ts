import { afterEach, describe, expect, it, vi } from "vitest";
import { albumId, article, artistId, linksOf, releaseGroupRelations } from "./lookup";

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

describe("albumId", () => {
  it("tries again when MusicBrainz is busy", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (++calls < 3 ? new Response("busy", { status: 503 }) : Response.json({})));
    await expect(albumId("B", "A", 0)).resolves.toBeNull();
    expect(calls).toBe(3);
  });

  it("prefers the album to a single of the same name, and ignores other artists", async () => {
    const group = (id: string, type: string, artist: string) => ({ id, title: "Same", "primary-type": type, "artist-credit": credit(id, artist) });
    serve({ "release-group?query": { "release-groups": [group("other", "Album", "Cover Band"), group("single", "Single", "Us"), group("lp", "Album", "Us")] } });
    await expect(albumId("Us", "Same", 0)).resolves.toBe("lp");
  });

  it("fails when the service does", async () => {
    vi.stubGlobal("fetch", async () => new Response("broken", { status: 500 }));
    await expect(releaseGroupRelations("g", 0)).rejects.toThrow("500");
  });
});

describe("article", () => {
  it("follows Wikidata to the introduction, and is nothing without that link", async () => {
    serve(articles);
    await expect(article(linked.relations)).resolves.toEqual({ title: "The Band", url: "https://en.wikipedia.org/wiki/The_Band", text: "A band." });
    await expect(article([])).resolves.toBeNull();
  });
});

describe("linksOf", () => {
  it("links to web addresses only", () => {
    const relations = [{ type: "discogs", url: { resource: "https://discogs.com/1" } }, { type: "bandcamp", url: { resource: "javascript:alert(1)" } }];
    expect(linksOf("release-group", "g", relations)).toEqual([
      { label: "MusicBrainz", url: "https://musicbrainz.org/release-group/g" },
      { label: "Discogs", url: "https://discogs.com/1" },
    ]);
  });
});
