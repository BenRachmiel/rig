import { describe, it, expect } from "vitest";
import { rank, type Graph } from "./rank";

const sim = (artist_mbid: string, score: number, name = artist_mbid) => ({ artist_mbid, name, score });
const none = new Set<string>();

describe("rank", () => {
  it("returns nothing for an empty graph", () => {
    expect(rank({}, ["a"], none)).toEqual([]);
  });

  it("ranks an artist pointed at by more seeds higher, all else equal", () => {
    // x and y each appear in two lists, so they share one IDF; only seed support differs.
    const graph: Graph = {
      a: [sim("x", 100), sim("y", 100)],
      b: [sim("x", 100)],
      c: [sim("y", 100)],
    };
    const out = rank(graph, ["a", "b"], none);
    expect(out.map((c) => c.mbid)).toEqual(["x", "y"]);
    expect(out[0].seeds).toEqual(["a", "b"]);
  });

  it("scores an artist that appears in every list at zero, below a niche one", () => {
    const graph: Graph = {
      a: [sim("hub", 100), sim("niche", 50)],
      b: [sim("hub", 100)],
      c: [sim("hub", 100)],
    };
    const out = rank(graph, ["a"], none);
    expect(out.map((c) => c.mbid)).toEqual(["niche", "hub"]);
    expect(out[0].score).toBeCloseTo(0.5 * Math.log(3));
    expect(out[1].score).toBe(0);
  });

  it("counts lists of artists that are not seeds towards the hub penalty", () => {
    const alone: Graph = { a: [sim("x", 100)], b: [sim("y", 100)] };
    const crowded: Graph = { ...alone, c: [sim("x", 100)], d: [sim("x", 100)] };
    const before = rank(alone, ["a"], none)[0].score;
    const after = rank(crowded, ["a"], none)[0].score;
    expect(after).toBeLessThan(before);
  });

  it("excludes owned artists by MBID and by lowercased name", () => {
    const graph: Graph = {
      a: [sim("x", 100, "Kept"), sim("y", 90, "Songs Ohia"), sim("z", 80, "Other")],
      b: [sim("w", 100)],
    };
    const out = rank(graph, ["a"], new Set(["x", "songs ohia"]));
    expect(out.map((c) => c.mbid)).toEqual(["z"]);
  });

  it("skips artists ListenBrainz returns without a name", () => {
    const graph: Graph = { a: [{ artist_mbid: "x", name: null, score: 100 }, sim("y", 90)], b: [sim("z", 100)] };
    expect(rank(graph, ["a"], none).map((c) => c.mbid)).toEqual(["y"]);
  });

  it("skips seeds that are unknown, empty or all zero-scored", () => {
    const graph: Graph = { a: [sim("x", 100)], b: [], c: [sim("y", 0)], d: [sim("z", 100)] };
    const out = rank(graph, ["missing", "b", "c", "a"], none);
    expect(out.map((c) => c.mbid)).toEqual(["x"]);
  });

  it("breaks ties by name so the order is deterministic", () => {
    const graph: Graph = { a: [sim("1", 100, "Zed"), sim("2", 100, "Abe")], b: [sim("3", 100)] };
    expect(rank(graph, ["a"], none).map((c) => c.name)).toEqual(["Abe", "Zed"]);
  });

  it("normalizes each seed by its own top score", () => {
    const graph: Graph = {
      loud: [sim("x", 10000), sim("y", 5000)],
      quiet: [sim("z", 10), sim("y", 10)],
      other: [sim("w", 1)],
    };
    const out = rank(graph, ["loud", "quiet"], none);
    const byId = Object.fromEntries(out.map((c) => [c.mbid, c.score]));
    expect(byId.x).toBeCloseTo(byId.z);
  });
});
