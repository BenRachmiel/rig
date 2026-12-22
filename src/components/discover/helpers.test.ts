import { describe, it, expect } from "vitest";
import { becauseText, deleteCluster, saveCluster } from "./helpers";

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
