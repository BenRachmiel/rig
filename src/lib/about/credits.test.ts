import { afterEach, describe, expect, it, vi } from "vitest";
import { creditsIn, editionOf, releaseOf } from "./credits";

const by = (type: string, name: string, attributes: string[] = []) => ({ type, attributes, artist: { id: name, name } });

afterEach(() => vi.unstubAllGlobals());

describe("creditsIn", () => {
  it("lists each person once with all they did, players first", () => {
    const recording = {
      relations: [
        by("producer", "Nigel"),
        by("instrument", "Jonny", ["guitar", "additional"]),
        by("instrument", "Jonny", ["drums (drum set)"]),
        by("vocal", "Thom"),
        by("engineer", "Tea", ["assistant"]),
        by("editor", "Ed"),
        { type: "performance", work: { relations: [by("lyricist", "Thom")] } },
      ],
    };
    expect(creditsIn({ relations: [by("design/illustration", "Stanley")], media: [{ tracks: [{ recording }] }] })).toEqual([
      { mbid: "Jonny", name: "Jonny", roles: ["guitar", "drums"] },
      { mbid: "Thom", name: "Thom", roles: ["vocals", "writing"] },
      { mbid: "Nigel", name: "Nigel", roles: ["producer"] },
      { mbid: "Stanley", name: "Stanley", roles: ["artwork"] },
    ]);
  });
});

describe("editionOf", () => {
  it("names each label once, with a catalogue number where there is one", () => {
    const info = [
      { label: { name: "Parlophone" }, "catalog-number": null },
      { label: { name: "Parlophone" }, "catalog-number": "NODATA 01" },
      { label: { name: "Capitol" } },
      { label: { name: "[no label]" }, "catalog-number": "x" },
      { label: null, "catalog-number": "y" },
    ];
    expect(editionOf({ date: "1997-05-21", country: "GB", "label-info": info })).toEqual({
      date: "1997-05-21",
      country: "GB",
      labels: [{ name: "Parlophone", catalog: "NODATA 01" }, { name: "Capitol", catalog: "" }],
    });
  });

  it("leaves empty what is unknown", () => {
    expect(editionOf({})).toEqual({ date: "", country: "", labels: [] });
  });
});

describe("releaseOf", () => {
  it("reads the earliest dated release", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return Response.json(url.includes("release?") ? { releases: [{ id: "undated" }, { id: "later", date: "2001" }, { id: "first", date: "1997-05" }] } : {});
    });
    await expect(releaseOf("rg", { pauseMs: 0 })).resolves.toMatchObject({ credits: [] });
    expect(asked[1]).toContain("/release/first?inc=recordings+labels+");
  });

  it("prefers an exact date to a vague one of the same time, over every page", async () => {
    const pages = [[{ id: "year", date: "1969" }, { id: "month", date: "1969-09" }], [{ id: "day", date: "1969-09-26" }]];
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (!url.includes("release?")) return Response.json({});
      return Response.json({ "release-count": 3, releases: pages[url.includes("offset=0&") ? 0 : 1] });
    });
    await releaseOf("rg", { pauseMs: 0 });
    expect(asked[1]).toContain("offset=2&");
    expect(asked[2]).toContain("/release/day?");
  });

  it("has nothing for a group without releases", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ releases: [] }));
    await expect(releaseOf("rg", { pauseMs: 0 })).resolves.toBeNull();
  });
});
