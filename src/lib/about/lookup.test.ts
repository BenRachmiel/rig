import { afterEach, describe, expect, it, vi } from "vitest";
import { albumId, article, artistId, linksOf } from "./lookup";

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

const turn = { pauseMs: 0 };
const group = (id: string, artist: string, name = "Same", type = "Album") => ({ id, title: "Same", "primary-type": type, "artist-credit": credit(artist, name) });

describe("artistId", () => {
  /** A release-group search answers by the album named in it. */
  const albumsBy = (byAlbum: Record<string, string[]>) =>
    serve(Object.fromEntries(Object.entries(byAlbum).map(([title, ids]) => [
      `releasegroup%3A%22${title}%22`,
      { "release-groups": ids.map((id) => ({ id: `${id}-${title}`, title, "artist-credit": credit(id, "Twin") })) },
    ])));

  it("tells namesakes apart by their albums", async () => {
    albumsBy({ Home: ["a", "b"], Rare: ["b"] });
    await expect(artistId("Twin", ["Home", "Rare"], turn)).resolves.toBe("b");
  });

  it("does not guess when the albums fit more than one, or none of the same one", async () => {
    albumsBy({ Home: ["a", "b"], Hits: ["a", "b"] });
    await expect(artistId("Twin", ["Home", "Hits"], turn)).resolves.toBeNull();
    albumsBy({ Home: ["a", "b"], Rare: ["c"] });
    await expect(artistId("Twin", ["Home", "Rare"], turn)).resolves.toBeNull();
  });

  it("takes the only artist of the name, comparing names as folder names", async () => {
    serve({ "artist?query": { artists: [{ id: "a", name: "AC/DC" }, { id: "b", name: "Other" }] } });
    await expect(artistId("ACDC", [], turn)).resolves.toBe("a");
    serve({ "artist?query": { artists: [{ id: "a", name: "Twin" }, { id: "b", name: "Twin" }] } });
    await expect(artistId("Twin", [], turn)).resolves.toBeNull();
  });
});

describe("albumId", () => {
  it("prefers the album to a single of the same name, and ignores other artists", async () => {
    serve({ "release-group?query": { "release-groups": [group("other", "x", "Cover Band"), group("single", "us", "Us", "Single"), group("lp", "us", "Us")] } });
    await expect(albumId("Us", "Same", null, turn)).resolves.toBe("lp");
  });

  it("goes by the artist's id when it is known, and does not guess when it is not", async () => {
    const asked = serve({ "release-group?query": { "release-groups": [group("theirs", "a", "Twin"), group("ours", "b", "Twin")] } });
    await expect(albumId("Twin", "Same", "b", turn)).resolves.toBe("ours");
    expect(asked[0]).toContain("arid:b");
    await expect(albumId("Twin", "Same", null, turn)).resolves.toBeNull();
  });
});

describe("article", () => {
  it("follows Wikidata to the introduction, and is nothing without that link", async () => {
    serve(articles);
    await expect(article(linked.relations)).resolves.toEqual({ title: "The Band", url: "https://en.wikipedia.org/wiki/The_Band", text: "A band." });
    await expect(article([])).resolves.toBeNull();
  });
});

describe("article", () => {
  it("does not take an error for there being no article", async () => {
    serve({ "wikidata.org": { error: { code: "maxlag" } } });
    await expect(article(linked.relations)).rejects.toThrow("maxlag");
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
