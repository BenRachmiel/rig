import { describe, it, expect } from "vitest";
import { dismissedItems, unmatchedArtists } from "./overview";
import { emptyState } from "./store";

describe("dismissedItems", () => {
  it("names each dismissed MBID from the similarity lists, sorted by name", () => {
    const state = {
      ...emptyState(),
      dismissed: ["m2", "m1"],
      graph: { s: [{ artist_mbid: "m1", name: "Zebra", score: 1 }, { artist_mbid: "m2", name: "Ant", score: 1 }] },
    };
    expect(dismissedItems(state)).toEqual([{ mbid: "m2", name: "Ant" }, { mbid: "m1", name: "Zebra" }]);
  });

  it("falls back to the MBID for an artist no list mentions any more", () => {
    expect(dismissedItems({ ...emptyState(), dismissed: ["gone"] })).toEqual([{ mbid: "gone", name: "gone" }]);
  });

  it("is empty when nothing was dismissed", () => {
    expect(dismissedItems(emptyState())).toEqual([]);
  });
});

describe("unmatchedArtists", () => {
  it("lists library artists without an MBID, sorted, and respects hand-set MBIDs", () => {
    const state = {
      ...emptyState(),
      library: ["Zed", "Fixed", "Hit", "Anri"],
      artists: { Zed: { mbid: null, at: 1 }, Hit: { mbid: "m", at: 1 }, Fixed: { mbid: null, at: 1 } },
      overrides: { Fixed: "by-hand" },
    };
    expect(unmatchedArtists(state)).toEqual(["Anri", "Zed"]);
  });
});
