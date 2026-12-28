import { afterEach, describe, expect, it, vi } from "vitest";
import { aboutAlbum, aboutArtist } from "./lookup";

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

describe("aboutArtist", () => {
  it("tells namesakes apart by an album in the library", async () => {
    const asked = serve({ "release-group?query": { "release-groups": [{ id: "g", title: "Debut", "artist-credit": credit("right", "The Band") }] }, ...articles });
    await expect(aboutArtist({ artist: "The Band", albums: ["Debut"] }, 0)).resolves.toEqual({
      title: "The Band", url: "https://en.wikipedia.org/wiki/The_Band", text: "A band.",
    });
    expect(asked.some((u) => u.includes("/artist/right?"))).toBe(true);
  });

  it("does not guess between artists of one name", async () => {
    const asked = serve({ "artist?query": { artists: [{ id: "a", name: "Twin" }, { id: "b", name: "Twin" }] }, ...articles });
    await expect(aboutArtist({ artist: "Twin", albums: [] }, 0)).resolves.toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("takes the only artist of the name, comparing names as folder names", async () => {
    const asked = serve({ "artist?query": { artists: [{ id: "a", name: "AC/DC" }, { id: "b", name: "Other" }] }, ...articles });
    await expect(aboutArtist({ artist: "ACDC", albums: [] }, 0)).resolves.not.toBeNull();
    expect(asked[1]).toContain("/artist/a?");
  });

  it("skips the search when the id is already known", async () => {
    const asked = serve(articles);
    await aboutArtist({ artist: "X", albums: ["Y"], mbid: "known" }, 0);
    expect(asked[0]).toContain("/artist/known?");
  });
});

describe("aboutAlbum", () => {
  it("tries again when MusicBrainz is busy", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (++calls < 3 ? new Response("busy", { status: 503 }) : Response.json({})));
    await expect(aboutAlbum("B", "A", 0)).resolves.toBeNull();
    expect(calls).toBe(3);
  });

  it("prefers the album to a single of the same name, and ignores other artists", async () => {
    const group = (id: string, type: string, artist: string) => ({ id, title: "Same", "primary-type": type, "artist-credit": credit(id, artist) });
    const asked = serve({ "release-group?query": { "release-groups": [group("other", "Album", "Cover Band"), group("single", "Single", "Us"), group("lp", "Album", "Us")] }, ...articles });
    await aboutAlbum("Us", "Same", 0);
    expect(asked[1]).toContain("/release-group/lp?");
  });

  it("is nothing without a link to an article, and fails when a service does", async () => {
    serve({ "release-group?query": { "release-groups": [{ id: "g", title: "A", "artist-credit": credit("x", "B") }] } });
    await expect(aboutAlbum("B", "A", 0)).resolves.toBeNull();
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await expect(aboutAlbum("B", "A", 0)).rejects.toThrow("503");
  });
});
