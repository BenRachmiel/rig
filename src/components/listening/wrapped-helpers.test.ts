import { describe, it, expect } from "vitest";
import { formatCount, gradientFor, hourBars, hueOf, initialOf, topGenres } from "./wrapped-helpers";

describe("formatCount", () => {
  it.each([[0, "0"], [999, "999"], [12480, "12,480"], [1234567, "1,234,567"], [41.6, "42"]])("%s -> %s", (n, text) => {
    expect(formatCount(n)).toBe(text);
  });
});

describe("hueOf / gradientFor", () => {
  it("is stable for a name and within the colour wheel", () => {
    expect(hueOf("Weyes Blood")).toBe(hueOf("Weyes Blood"));
    for (const name of ["", "A", "Sigur Rós", "山下達郎", "x".repeat(500)]) {
      expect(hueOf(name)).toBeGreaterThanOrEqual(0);
      expect(hueOf(name)).toBeLessThan(360);
    }
  });

  it("gives different names different looks (most of the time)", () => {
    const hues = new Set(["AIR", "Fleet Foxes", "MF DOOM", "Swans", "The Cure", "Yes"].map(hueOf));
    expect(hues.size).toBeGreaterThan(4);
  });

  it("builds a CSS gradient from the hue", () => {
    expect(gradientFor("AIR")).toMatch(/^linear-gradient\(135deg, oklch\(0\.62 0\.19 \d+\), oklch\(0\.38 0\.15 \d+\)\)$/);
  });
});

describe("initialOf", () => {
  it.each([["Weyes Blood", "W"], ["The Cure", "C"], ["the smiths", "S"], ["  air ", "A"], ["山下達郎", "山"], ["The", "T"], ["", "?"]])(
    "%j -> %j",
    (name, initial) => {
      expect(initialOf(name)).toBe(initial);
    },
  );
});

describe("topGenres", () => {
  const genres = [{ name: "Rock", plays: 30 }, { name: "Indie Folk", plays: 50 }, { name: "Jazz", plays: 20 }, { name: "Folk", plays: 0 }];

  it("orders by plays and gives each a whole-percent share", () => {
    expect(topGenres(genres)).toEqual([
      { name: "Indie Folk", plays: 50, percent: 50 },
      { name: "Rock", plays: 30, percent: 30 },
      { name: "Jazz", plays: 20, percent: 20 },
    ]);
  });

  it("limits the count and breaks ties by name", () => {
    expect(topGenres([{ name: "B", plays: 5 }, { name: "A", plays: 5 }], 1).map((g) => g.name)).toEqual(["A"]);
  });

  it("is empty with no genre plays", () => {
    expect(topGenres([])).toEqual([]);
    expect(topGenres([{ name: "Rock", plays: 0 }])).toEqual([]);
  });

  it("does not modify its input", () => {
    const copy = JSON.stringify(genres);
    topGenres(genres);
    expect(JSON.stringify(genres)).toBe(copy);
  });
});

describe("hourBars", () => {
  it("scales to the busiest hour", () => {
    expect(hourBars([0, 5, 10, 0])).toEqual([0, 0.5, 1, 0]);
  });

  it("is all zero when nothing was played, and for no data", () => {
    expect(hourBars([0, 0, 0])).toEqual([0, 0, 0]);
    expect(hourBars([])).toEqual([]);
  });
});
