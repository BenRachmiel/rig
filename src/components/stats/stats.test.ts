import { describe, expect, it } from "vitest";
import { DEFAULT_QUERY } from "@/lib/stats/query";
import { needsPlays } from "./library-tab";
import { activeFilters } from "./query-controls";
import { choices } from "./user-picker";

describe("choices", () => {
  it("offers everybody first, then you, then the others by name", () => {
    const users = [{ id: "3", name: "Zed" }, { id: "2", name: "Me" }, { id: "1", name: "Ann" }];
    expect(choices(users, "2").map((c) => c.label)).toEqual(["Everybody", "Me (you)", "Ann", "Zed"]);
  });
});

describe("activeFilters", () => {
  it("counts a range once and ignores how the answer is drawn", () => {
    expect(activeFilters({ ...DEFAULT_QUERY, view: "line", group: "added" })).toBe(0);
    expect(activeFilters({ ...DEFAULT_QUERY, yearFrom: "1990", yearTo: "1999", favorites: true })).toBe(2);
  });
});

describe("needsPlays", () => {
  it("is true only when the answer depends on them", () => {
    expect(needsPlays(DEFAULT_QUERY)).toBe(false);
    expect(needsPlays({ ...DEFAULT_QUERY, measure: "plays" })).toBe(true);
    expect(needsPlays({ ...DEFAULT_QUERY, played: "never" })).toBe(true);
    expect(needsPlays({ ...DEFAULT_QUERY, view: "songs", measure: "plays" })).toBe(false);
  });
});
