import { describe, expect, it } from "vitest";
import { answer, DEFAULT_QUERY, fromParams, presets, toParams, type LibrarySong, type Query } from "./query";

const song = (id: string, over: Partial<LibrarySong> = {}): LibrarySong => ({
  id, title: id, artist: "A", artistId: "a1", album: "One", albumId: "al1", year: 1999, genre: "Rock",
  duration: 1800, size: 5e8, suffix: "mp3", created: "2026-01-15T12:00:00Z", ...over,
});
const songs = [
  song("s1", { userRating: 5 }),
  song("s2", { genre: "Folk", year: 2026, starred: "2026-02-01T00:00:00Z" }),
  song("s3", { genre: "Folk", year: 2026, albumId: "al2", album: "Two", artistId: "a2", artist: "Bee", suffix: "flac", created: "2026-04-15T12:00:00Z" }),
];
const counts = new Map([["s1", 4]]);
const ask = (over: Partial<Query>) => answer(songs, counts, { ...DEFAULT_QUERY, ...over });
const values = (over: Partial<Query>) => ask(over).rows.map((r) => [r.label, r.value]);
const ids = (over: Partial<Query>) => ask(over).songs.map((s) => s.id);
const preset = (name: string) => presets(2026).find((p) => p.name === name)!.query;

describe("answer", () => {
  it("charts the genres of one release year", () => {
    expect(values(preset("Genres of 2026 releases"))).toEqual([["Folk", 2]]);
  });

  it("lists the five-star songs", () => {
    expect(ids(preset("5-star songs"))).toEqual(["s1"]);
  });

  it("runs a total over every month songs were added, quiet ones included", () => {
    expect(ask(preset("Library over time")).rows.map((r) => [r.key, r.value])).toEqual([
      ["2026-01", 2], ["2026-02", 2], ["2026-03", 2], ["2026-04", 3],
    ]);
  });

  it("counts an album once in a running total", () => {
    const rows = answer([...songs, song("s4", { created: "2026-04-20T12:00:00Z" })], counts,
      { ...DEFAULT_QUERY, measure: "albums", group: "added", total: true }).rows;
    expect(rows[rows.length - 1].value).toBe(2);
  });

  it("calls an album unplayed only when none of its songs was played", () => {
    expect(values(preset("Albums never played"))).toEqual([["Two · Bee", 1]]);
    expect(ids({ played: "never" })).toEqual(["s2", "s3"]);
  });

  it("measures plays, size and hours", () => {
    expect(values({ measure: "plays", group: "decade" })).toEqual([["1990s", 4], ["2020s", 0]]);
    expect(values({ measure: "gigabytes", group: "format" })).toEqual([["MP3", 1], ["FLAC", 0.5]]);
    expect(values({ measure: "hours", group: "artist" })).toEqual([["A", 1], ["Bee", 0.5]]);
  });

  it("filters by favorite, artist, format and day added", () => {
    expect(ids({ favorites: true })).toEqual(["s2"]);
    expect(ids({ artist: "be" })).toEqual(["s3"]);
    expect(ids({ format: "FLAC" })).toEqual(["s3"]);
    expect(ids({ addedTo: "2026-01-31" })).toEqual(["s1", "s2"]);
    expect(ids({ addedFrom: "2026-02-01" })).toEqual(["s3"]);
  });

  it("leaves what has no date off a time axis", () => {
    const rows = answer([song("x", { year: undefined })], counts, { ...DEFAULT_QUERY, group: "year" }).rows;
    expect(rows).toEqual([]);
  });
});

describe("addresses", () => {
  it("keeps only what differs from the default, and reads it back", () => {
    const query: Query = { ...DEFAULT_QUERY, view: "line", total: true, yearFrom: "1990" };
    expect(toParams(query).toString()).toBe("view=line&total=true&yearFrom=1990");
    expect(fromParams(toParams(query))).toEqual(query);
  });

  it("ignores choices it does not know", () => {
    expect(fromParams(new URLSearchParams("measure=toString&group=mood&extra=1"))).toEqual(DEFAULT_QUERY);
  });
});
