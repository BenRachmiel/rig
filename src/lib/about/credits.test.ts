import { afterEach, describe, expect, it, vi } from "vitest";
import { creditsIn, creditsOf } from "./credits";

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

describe("creditsOf", () => {
  it("reads the earliest dated release", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return Response.json(url.includes("release?") ? { releases: [{ id: "undated" }, { id: "later", date: "2001" }, { id: "first", date: "1997-05" }] } : {});
    });
    await expect(creditsOf("rg", { pauseMs: 0 })).resolves.toEqual([]);
    expect(asked[1]).toContain("/release/first?");
  });

  it("has nothing for a group without releases", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ releases: [] }));
    await expect(creditsOf("rg", { pauseMs: 0 })).resolves.toBeNull();
  });
});
