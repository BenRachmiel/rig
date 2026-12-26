import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCandidates, albumLink, findEditions, guessAlbum } from "./candidates";
import { folder, track } from "./fixtures";
import type { Candidate } from "./types";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("guessAlbum", () => {
  const guess = (path: string, tags = {}) => guessAlbum(folder("F1", path, [track("T1", "a.mp3", 1, tags)]));

  it("believes the tags first", () => {
    expect(guess("whatever", { artist: "A feat. B", albumArtist: "A", album: "X" })).toEqual({ artist: "A", album: "X" });
  });

  it("reads folder names", () => {
    expect(guess("The Doors - The Doors (1967)")).toEqual({ artist: "The Doors", album: "The Doors" });
    expect(guess("1987 - Solitude Standing")).toEqual({ artist: null, album: "Solitude Standing" });
    expect(guess("Something-Anything (1972)/CD1")).toEqual({ artist: null, album: "Something-Anything" });
    expect(guess("[1994]")).toEqual({ artist: null, album: "[1994]" });
  });
});

describe("addCandidates", () => {
  const group = { id: "g", title: "Album", score: 100, "primary-type": "Album", "first-release-date": "1979-10-19" };
  const release = (titles: string[], format = "CD") => ({
    "artist-credit": [{ name: "A", joinphrase: " & " }, { name: "B" }],
    media: [{ format, tracks: titles.map((title) => ({ title, length: 61_000 })) }],
  });
  const lookUp = async (known: Candidate[], album: string, sizes: number[] = []) => {
    const done = addCandidates(known, { artist: "A", album }, sizes, async () => false, new AbortController().signal);
    await Promise.all([vi.runAllTimersAsync(), done]);
    return done;
  };

  it("lists the usual editions, waits out a busy server and does not repeat an album", async () => {
    let busy = 2;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (busy-- > 0) return new Response("", { status: 503 });
      if (url.includes("/release-group?")) return Response.json({ "release-groups": [group] });
      return Response.json({ releases: [release(["1", "2", "bonus"]), release(["1", "2"]), release(["1", "2"]), release(["x"], "DVD")] });
    }));
    const known: Candidate[] = [];
    expect(await lookUp(known, "Album")).toBe(2);
    expect(known.map((c) => [c.id, c.tracks.length])).toEqual([["R1", 2], ["R2", 3]]);
    expect(known[0]).toMatchObject({ artist: "A & B", year: "1979", tracks: [{ position: "1-1", sec: 61 }, { position: "1-2" }] });
    expect(await lookUp(known, "Album")).toBe(0);
  });

  it("gives up on other errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    const failed = addCandidates([], { artist: null, album: "Other" }, [], async () => false, new AbortController().signal);
    await Promise.all([expect(failed).rejects.toThrow("400"), vi.runAllTimersAsync()]);
  });

  it("also offers a rare edition when a rip has as many tracks", async () => {
    const [ten, fifteen, three] = [10, 15, 3].map((n) => Array.from({ length: n }, (_, i) => String(i)));
    const deluxe = { ...release(ten), disambiguation: "deluxe", media: [...release(ten).media, ...release(three).media] };
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      Response.json(url.includes("/release-group?")
        ? { "release-groups": [{ ...group, id: "rare" }] }
        : { releases: [release(ten), release(ten), release(fifteen), release(fifteen), deluxe] }),
    ));
    const editions = async (sizes: number[]) => {
      const known: Candidate[] = [];
      await lookUp(known, "Rare", sizes);
      return known.map((c) => c.edition);
    };
    expect(await editions([])).toEqual(["CD, 10 tracks", "CD, 15 tracks"]);
    expect(await editions([13])).toEqual(["CD, 10 tracks", "CD, 15 tracks", "2 × CD, 10 + 3 tracks (deluxe)"]);
  });

  it("leaves out silence before a hidden track, unless the rip has it", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      Response.json(url.includes("/release-group?")
        ? { "release-groups": [{ ...group, id: "hidden" }] }
        : { releases: [release(["1", "[silence]", "[silence]", "Baby Jane"])] }),
    ));
    const [known, whole]: Candidate[][] = [[], []];
    await lookUp(known, "Hidden", [2]);
    expect(known[0].tracks.map((t) => [t.position, t.title])).toEqual([["1-1", "1"], ["1-2", "Baby Jane"]]);
    await lookUp(whole, "Hidden", [4]);
    expect(whole[0].tracks).toHaveLength(4);
  });

  it("searches again without the edition", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const query = new URL(url).searchParams.get("query");
      if (!query) return Response.json({ releases: [release(["1"])] });
      asked.push(query);
      return Response.json({ "release-groups": /2011|Limited/.test(query) ? [] : [{ ...group, id: "plain" }] });
    }));
    for (const album of ["Plain (2011)", "Plain [Limited Edition]", "Plain - 2011"]) expect(await lookUp([], album), album).toBe(1);
    expect(asked.every((q) => q.includes("artist:"))).toBe(true);
  });
});

describe("links", () => {
  it("reads album pages only", () => {
    const id = "2cb36662-3560-4b90-a0a5-7924ac039490";
    expect(albumLink("it is https://www.discogs.com/master/345153-Bon-Iver-Bon-Iver-Bon-Iver")).toEqual({ site: "discogs", type: "master", id: "345153" });
    expect(albumLink("https://www.discogs.com/de/release/12-X")).toEqual({ site: "discogs", type: "release", id: "12" });
    expect(albumLink(`https://musicbrainz.org/release-group/${id}`)).toEqual({ site: "musicbrainz", type: "release-group", id });
    expect(albumLink("https://www.discogs.com/artist/1")).toBeNull();
    expect(albumLink("Bon Iver")).toBeNull();
  });

  const follow = async (link: string) => {
    const done = findEditions(albumLink(link)!, [], async () => false, new AbortController().signal);
    await Promise.all([vi.runAllTimersAsync(), done]);
    return done;
  };

  it("get from Discogs to every edition through MusicBrainz", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(decodeURIComponent(url));
      if (url.includes("/url?")) return Response.json({ relations: [{ release_group: { id: "g1" } }] });
      if (url.includes("/release-group/g1")) return Response.json({ id: "g1", title: "Album", "first-release-date": "2011" });
      const media = [1, 2, 3].map((n) => [{ format: "CD", tracks: Array.from({ length: n }, () => ({ title: "x" })) }]);
      return Response.json({ releases: media.map((m) => ({ "artist-credit": [{ name: "A" }], media: m })) });
    }));
    expect((await follow("https://www.discogs.com/master/345153-Bon-Iver")).map((e) => e.edition)).toEqual(["CD, 1 tracks", "CD, 2 tracks", "CD, 3 tracks"]);
    expect(asked[0]).toContain("resource=https://www.discogs.com/master/345153&");
  });

  it("find nothing for a page MusicBrainz does not know", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    expect(await follow("https://www.discogs.com/master/9")).toEqual([]);
  });
});
