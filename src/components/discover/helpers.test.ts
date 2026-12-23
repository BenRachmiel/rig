import { describe, it, expect } from "vitest";
import { atLinkageFloor, becauseText, deleteCluster, nextLinkage, parseMbid, saveCluster } from "./helpers";

describe("becauseText", () => {
  it("lists a few artists in full", () => {
    expect(becauseText(["A", "B"])).toBe("A, B");
    expect(becauseText(["A", "B", "C"])).toBe("A, B, C");
  });

  it("counts the rest", () => {
    expect(becauseText(["A", "B", "C", "D", "E"])).toBe("A, B, C +2");
    expect(becauseText(["A", "B", "C"], 1)).toBe("A +2");
  });

  it("handles no artists", () => {
    expect(becauseText([])).toBe("");
  });
});

describe("saveCluster", () => {
  const clusters = { shoegaze: ["A"], jazz: ["B", "C"] };

  it("adds a new cluster without touching the others", () => {
    expect(saveCluster(clusters, null, "emo", ["D"])).toEqual({ ...clusters, emo: ["D"] });
  });

  it("replaces a cluster in place", () => {
    expect(saveCluster(clusters, "jazz", "jazz", ["B"]).jazz).toEqual(["B"]);
  });

  it("renames by dropping the old entry", () => {
    const out = saveCluster(clusters, "jazz", "fusion", ["B", "C"]);
    expect(out).toEqual({ shoegaze: ["A"], fusion: ["B", "C"] });
  });

  it("trims the name", () => {
    expect(Object.keys(saveCluster({}, null, "  emo  ", []))).toEqual(["emo"]);
  });

  it("does not modify its input", () => {
    saveCluster(clusters, "jazz", "fusion", []);
    expect(clusters).toEqual({ shoegaze: ["A"], jazz: ["B", "C"] });
  });
});

describe("deleteCluster", () => {
  it("removes one cluster and keeps the rest", () => {
    expect(deleteCluster({ a: ["1"], b: ["2"] }, "a")).toEqual({ b: ["2"] });
  });

  it("ignores a name that is not there", () => {
    expect(deleteCluster({ a: ["1"] }, "zzz")).toEqual({ a: ["1"] });
  });
});

describe("parseMbid", () => {
  const id = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

  it.each([
    [id],
    [`  ${id}\n`],
    [`https://musicbrainz.org/artist/${id}`],
    [`https://musicbrainz.org/artist/${id}/details?x=1`],
    [`https://beta.musicbrainz.org/artist/${id.toUpperCase()}`],
  ])("finds the ID in %j", (text) => {
    expect(parseMbid(text)).toBe(id);
  });

  it.each([[""], ["Radiohead"], ["a74b1b7f-71a5-4011-9441"], ["https://musicbrainz.org/artist/"]])(
    "returns null for %j",
    (text) => {
      expect(parseMbid(text)).toBeNull();
    },
  );
});

describe("nextLinkage", () => {
  it("loosens by a step each time and stops at the floor", () => {
    expect([0.13, 0.1, 0.07, 0.04].map(nextLinkage)).toEqual([0.1, 0.07, 0.04, 0.04]);
  });

  it("does not drift from float rounding", () => {
    let l = 0.13;
    for (let i = 0; i < 3; i++) l = nextLinkage(l);
    expect(l).toBe(0.04);
  });

  it("knows when it cannot go lower", () => {
    expect(atLinkageFloor(0.04)).toBe(true);
    expect(atLinkageFloor(0.07)).toBe(false);
  });
});
