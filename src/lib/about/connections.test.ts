import { describe, expect, it } from "vitest";
import { emptyState } from "@/lib/discover/store";
import { connectionsIn, missingFrom, releasesIn } from "./connections";
import { folderFinder } from "./in-library";

const rel = (type: string, direction: "forward" | "backward", name: string) => ({ type, direction, artist: { id: name, name } });

describe("connectionsIn", () => {
  it("names each tie once, by which way it points, and drops the rest", () => {
    const found = connectionsIn([
      rel("member of band", "backward", "Thom"),
      rel("member of band", "backward", "Thom"),
      rel("member of band", "forward", "Atoms"),
      rel("tribute", "backward", "Copyists"),
    ]);
    expect(found.map((c) => [c.name, c.why])).toEqual([["Thom", "Member"], ["Atoms", "Member of"]]);
  });
});

describe("missing releases", () => {
  const releases = releasesIn([
    { id: "1", title: "OK Computer", "first-release-date": "1997-05-21" },
    { id: "2", title: "Kid A", "first-release-date": "2000" },
    { id: "3", title: "Live", "first-release-date": "2001", "secondary-types": ["Live"] },
    { id: "4", title: "Unreleased" },
  ]);

  it("are the proper releases, newest first, that no folder holds under any edition", () => {
    expect(releases.map((r) => r.title)).toEqual(["Kid A", "OK Computer"]);
    expect(missingFrom(releases, ["ok computer (Remastered)"])).toEqual([{ mbid: "2", title: "Kid A", year: "2000" }]);
  });
});

describe("folderFinder", () => {
  it("goes by id, then by a name not known to be someone else's", () => {
    const state = emptyState();
    state.artists["Thom Y"] = { mbid: "thom", at: 0 };
    state.artists.Air = { mbid: "other-air", at: 0 };
    const locate = folderFinder(state, ["Thom Y", "Air", "Low"]);
    expect(["thom", "air", "low"].map((mbid) => locate({ mbid, name: { thom: "Thom Yorke", air: "Air", low: "Low" }[mbid]! }).folder)).toEqual(["Thom Y", undefined, "Low"]);
  });
});
