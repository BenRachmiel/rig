import { describe, expect, it } from "vitest";
import type { AlbumSummary, SongID3 } from "@/types/api";
import { lastMonths, placeOf, playsByPlace, summarise, type Track } from "./my-plays";

const track = (id: string, duration = 60): Track => ({ song: { id, duration } as SongID3, album: {} as AlbumSummary, index: 0 });

describe("lastMonths", () => {
  it("ends with this month, across a new year, with whole months", () => {
    expect(lastMonths(new Date(2028, 2, 15), 4)).toEqual([
      { key: "2027-12", from: "2027-12-01", to: "2027-12-31" },
      { key: "2028-01", from: "2028-01-01", to: "2028-01-31" },
      { key: "2028-02", from: "2028-02-01", to: "2028-02-29" },
      { key: "2028-03", from: "2028-03-01", to: "2028-03-31" },
    ]);
  });
});

describe("playsByPlace", () => {
  it("keeps the discs of an album apart, by preamp's name for them", () => {
    const song = (id: string, discNumber: number) =>
      ({ song: { id, discNumber, track: 1, title: "Intro" } as SongID3, album: {} as AlbumSummary, index: 0 });
    const plays = playsByPlace([song("a", 1), song("b", 2)], new Map([["a", 5], ["b", 2]]));
    expect(plays.get(placeOf(1, 1, "Intro"))).toBe(5);
    expect(plays.get(placeOf(2, 1, "Intro"))).toBe(2);
  });
});

describe("summarise", () => {
  it("totals plays and time, and ranks what was played", () => {
    const summary = summarise([track("a"), track("b", 100), track("c")], new Map([["a", 1], ["b", 3]]));
    expect(summary).toMatchObject({ plays: 4, seconds: 360 });
    expect(summary.top.map((t) => t.song.id)).toEqual(["b", "a"]);
  });
});
