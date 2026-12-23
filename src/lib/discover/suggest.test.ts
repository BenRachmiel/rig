import { describe, it, expect } from "vitest";
import { MAX_CLUSTER, MIN_CLUSTER, suggestClusters } from "./suggest";
import { emptyState, type State } from "./store";

const row = (artist_mbid: string, score = 100) => ({ artist_mbid, name: artist_mbid, score });

/** `artists` all point at the same `shared` candidates (plus one of their own), so they resemble each other. */
function scene(prefix: string, count: number, shared: string[]) {
  const graph: State["graph"] = {};
  const artists: State["artists"] = {};
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const name = `${prefix}${i}`;
    names.push(name);
    artists[name] = { mbid: `m-${name}`, at: 1 };
    graph[`m-${name}`] = [...shared.map((s) => row(s)), row(`own-${name}`, 10)];
  }
  return { graph, artists, names };
}

/** Lists of other artists (not in the library) keep a shared candidate's IDF above zero, as in real data. */
const background = () =>
  Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`bg${i}`, [row(`bg-only-${i}`)]]));

function build(...scenes: ReturnType<typeof scene>[]): State {
  return {
    ...emptyState(),
    library: scenes.flatMap((s) => s.names),
    artists: Object.assign({}, ...scenes.map((s) => s.artists)),
    graph: Object.assign(background(), ...scenes.map((s) => s.graph)),
  };
}

describe("suggestClusters", () => {
  it("returns nothing for an empty library", () => {
    expect(suggestClusters(emptyState())).toEqual([]);
  });

  it("groups artists that share related artists and keeps unrelated scenes apart", () => {
    const state = build(scene("a", 4, ["x1", "x2", "x3", "x4"]), scene("b", 4, ["y1", "y2", "y3", "y4"]));
    const out = suggestClusters(state);
    expect(out.map((c) => [...c.members].sort())).toEqual([
      ["a0", "a1", "a2", "a3"],
      ["b0", "b1", "b2", "b3"],
    ]);
  });

  it("drops groups smaller than the minimum", () => {
    const state = build(scene("a", MIN_CLUSTER - 1, ["x1", "x2", "x3"]), scene("b", 4, ["y1", "y2", "y3"]));
    const out = suggestClusters(state);
    expect(out).toHaveLength(1);
    expect(out[0].members.every((m) => m.startsWith("b"))).toBe(true);
  });

  it("does not let a group grow past the cap", () => {
    const big = scene("a", MAX_CLUSTER + 6, ["x1", "x2", "x3"]);
    const out = suggestClusters(build(big, scene("b", 4, ["y1", "y2", "y3"])));
    expect(Math.max(...out.map((c) => c.members.length))).toBeLessThanOrEqual(MAX_CLUSTER);
    const clustered = out.flatMap((c) => c.members).filter((m) => m.startsWith("a"));
    expect(clustered.length).toBeGreaterThan(MAX_CLUSTER);
  });

  it("leaves out artists with no MBID or no similarity data", () => {
    const state = build(scene("a", 4, ["x1", "x2", "x3"]));
    state.library.push("nomatch", "nodata");
    state.artists.nomatch = { mbid: null, at: 1 };
    state.artists.nodata = { mbid: "m-nodata", at: 1 };
    state.graph["m-nodata"] = [];
    expect(suggestClusters(state).flatMap((c) => c.members).sort()).toEqual(["a0", "a1", "a2", "a3"]);
  });

  it("uses a hand-set MBID over the lookup", () => {
    const state = build(scene("a", 3, ["x1", "x2", "x3"]), scene("b", 3, ["y1", "y2", "y3"]));
    state.library.push("c");
    state.artists.c = { mbid: null, at: 1 };
    state.overrides = { c: "m-a0" };
    const group = suggestClusters(state).find((c) => c.members.includes("c"));
    expect(group?.members).toContain("a0");
  });

  it("names a group after its three most typical members, most typical first", () => {
    const state = build(scene("a", 4, ["x1", "x2", "x3", "x4"]));
    // a0 is the odd one out: it shares only half its list with the others
    state.graph["m-a0"] = [row("x1"), row("x2"), row("z1"), row("z2")];
    const [only] = suggestClusters(state);
    expect(only.members[only.members.length - 1]).toBe("a0");
    expect(only.name).toBe(only.members.slice(0, 3).join(" · "));
    expect(only.name).not.toContain("a0");
  });

  it("lists bigger groups first", () => {
    const state = build(scene("s", 3, ["x1", "x2", "x3"]), scene("l", 5, ["y1", "y2", "y3"]));
    expect(suggestClusters(state).map((c) => c.members.length)).toEqual([5, 3]);
  });

  it("gives the same answer every time", () => {
    const state = build(scene("a", 5, ["x1", "x2", "x3"]), scene("b", 5, ["y1", "y2", "y3"]));
    expect(suggestClusters(state)).toEqual(suggestClusters(state));
  });

  it("does not modify the state", () => {
    const state = build(scene("a", 4, ["x1", "x2", "x3"]));
    const before = JSON.stringify(state);
    suggestClusters(state);
    expect(JSON.stringify(state)).toBe(before);
  });

  it("finds nothing when every list is the same, since IDF cancels all shared artists", () => {
    const state = build(scene("a", 5, ["x1", "x2"]));
    state.graph = Object.fromEntries(Object.keys(state.graph).map((k) => [k, [row("x1"), row("x2")]]));
    expect(suggestClusters(state)).toEqual([]);
  });
});

describe("suggestClusters options", () => {
  const twoScenes = () => build(scene("a", 3, ["x1", "x2", "x3"]), scene("b", 3, ["y1", "y2", "y3"]));

  it("leaves out excluded artists and still groups the rest", () => {
    const out = suggestClusters(twoScenes(), { exclude: new Set(["a0", "a1", "a2"]) });
    expect(out.map((c) => [...c.members].sort())).toEqual([["b0", "b1", "b2"]]);
  });

  it("does not let an excluded artist back in through a looser setting", () => {
    const out = suggestClusters(twoScenes(), { exclude: new Set(["a0"]), minLinkage: 0 });
    expect(out.flatMap((c) => c.members)).not.toContain("a0");
  });

  it("finds looser, larger groups when asked to merge at a lower similarity", () => {
    const strict = suggestClusters(twoScenes());
    const loose = suggestClusters(twoScenes(), { minLinkage: 0 });
    expect(strict).toHaveLength(2);
    expect(loose).toHaveLength(1);
    expect(loose[0].members).toHaveLength(6);
  });

  it("keeps the IDF of the whole graph when artists are excluded, so hubs stay discounted", () => {
    const state = twoScenes();
    const all = suggestClusters(state).map((c) => c.members.length);
    const some = suggestClusters(state, { exclude: new Set(["b0"]) }).map((c) => c.members.length);
    expect(all).toEqual([3, 3]);
    expect(some).toEqual([3]);
  });

  it("ignores names that are not in the library", () => {
    expect(suggestClusters(twoScenes(), { exclude: new Set(["nobody"]) })).toHaveLength(2);
  });
});
