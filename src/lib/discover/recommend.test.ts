import { describe, it, expect } from "vitest";
import { recommend } from "./recommend";
import { emptyState, type State } from "./store";

const row = (id: string, score = 100, name = id) => ({ artist_mbid: id, name, score });

/** Library: A (m-a) and B (m-b) have lists; C is in the library with no MBID. */
function fixture(): State {
  return {
    ...emptyState(),
    library: ["A", "B", "C"],
    artists: { A: { mbid: "m-a", at: 1 }, B: { mbid: "m-b", at: 1 }, C: { mbid: null, at: 1 } },
    graph: {
      "m-a": [row("x"), row("y", 50), row("m-b", 90, "B")],
      "m-b": [row("x"), row("z")],
    },
  };
}

describe("recommend", () => {
  it("seeds from the whole library and says which artists led to each pick", () => {
    const out = recommend(fixture(), null, 10)!;
    expect(out.seeds).toBe(2);
    expect(out.skipped).toEqual(["C"]);
    const x = out.items.find((i) => i.mbid === "x")!;
    expect(x.because).toEqual(["A", "B"]);
  });

  it("never returns an artist the user owns, by MBID or by name", () => {
    const state = fixture();
    state.graph["m-a"].push(row("other", 80, "c")); // folder "C" in lowercase
    const ids = recommend(state, null, 10)!.items.map((i) => i.mbid);
    expect(ids).not.toContain("m-b");
    expect(ids).not.toContain("other");
  });

  it("leaves out dismissed artists", () => {
    const state = fixture();
    state.dismissed = ["x"];
    expect(recommend(state, null, 10)!.items.map((i) => i.mbid)).not.toContain("x");
  });

  it("limits the number of results", () => {
    expect(recommend(fixture(), null, 1)!.items).toHaveLength(1);
  });

  it("seeds only from the members of a cluster", () => {
    const state = fixture();
    state.clusters = { solo: ["B"] };
    const out = recommend(state, "solo", 10)!;
    expect(out.seeds).toBe(1);
    expect(out.items.map((i) => i.mbid).sort()).toEqual(["x", "z"]);
    expect(out.items.every((i) => i.because.join() === "B")).toBe(true);
  });

  it("reports cluster members it cannot use, instead of failing", () => {
    const state = fixture();
    state.clusters = { mixed: ["A", "C"] };
    expect(recommend(state, "mixed", 10)!.skipped).toEqual(["C"]);
  });

  it("uses a hand-set MBID over the lookup", () => {
    const state = fixture();
    state.overrides = { C: "m-b" };
    expect(recommend(state, null, 10)!.seeds).toBe(2);
    expect(recommend(state, null, 10)!.skipped).toEqual([]);
  });

  it("gives an empty result when no list is known yet", () => {
    const state = { ...emptyState(), library: ["A"] };
    expect(recommend(state, null, 10)).toEqual({ seeds: 0, skipped: ["A"], items: [] });
  });

  it("returns null for an unknown cluster", () => {
    expect(recommend(fixture(), "nope", 10)).toBeNull();
  });
});
