import { describe, it, expect } from "vitest";
import { demoListening } from "@/lib/listening-demo";
import { genreSlices } from "./genre-chart";
import { statTiles } from "./stat-cards";
import { topRows } from "./top-lists";

describe("genreSlices", () => {
  const genres = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `g${i}`, plays: 100 - i }));

  it("keeps up to five genres, each with its own chart color", () => {
    const slices = genreSlices(genres(3));
    expect(slices.map((s) => s.name)).toEqual(["g0", "g1", "g2"]);
    expect(slices.map((s) => s.fill)).toEqual(["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"]);
  });

  it("folds the rest into one muted Other slice that preserves the total", () => {
    const all = genres(8);
    const slices = genreSlices(all);
    expect(slices).toHaveLength(6);
    expect(slices[5]).toMatchObject({ name: "Other", plays: 95 + 94 + 93 });
    expect(slices[5].fill).not.toMatch(/chart-/); // visibly distinct from the real genres
    expect(slices.reduce((n, s) => n + s.plays, 0)).toBe(all.reduce((n, g) => n + g.plays, 0));
  });

  it("handles no genres", () => {
    expect(genreSlices([])).toEqual([]);
  });
});

describe("topRows", () => {
  const stats = demoListening("30d");

  it("uses the artist's most-played album as artwork", () => {
    const [first] = topRows(stats, "artists");
    expect(first.title).toBe(stats.topArtists[0].name);
    expect(first.albumId).toBe(stats.topArtists[0].albumId);
    expect(first.subtitle).toBeUndefined();
  });

  it("shows the artist under albums and songs", () => {
    expect(topRows(stats, "albums")[0].subtitle).toBe(stats.topAlbums[0].artist);
    const song = topRows(stats, "songs")[0];
    expect(song.subtitle).toBe(stats.topSongs[0].artist);
    expect(song.albumId).toBe(stats.topSongs[0].albumId);
  });
});

describe("statTiles", () => {
  it("labels daily ranges in days and monthly ranges in months", () => {
    expect(statTiles(demoListening("30d")).map((t) => t.label)).toEqual(["Active days", "Longest streak", "Busiest day", "Per active day"]);
    expect(statTiles(demoListening("1y")).map((t) => t.label)).toEqual(["Active months", "Longest streak", "Busiest month", "Per active month"]);
  });

  it("singularises a one-day streak and shows a dash when nothing was played", () => {
    const empty = { ...demoListening("7d"), series: demoListening("7d").series.map((p) => ({ ...p, plays: 0 })) };
    const tiles = statTiles({ ...empty, totals: { ...empty.totals, plays: 0 } });
    expect(tiles[1].value).toBe("0 days");
    expect(tiles[2].value).toBe("–");
    const one = { ...empty, series: empty.series.map((p, i) => ({ ...p, plays: i === 3 ? 5 : 0 })) };
    expect(statTiles({ ...one, totals: { ...one.totals, plays: 5 } })[1].value).toBe("1 day");
  });
});
