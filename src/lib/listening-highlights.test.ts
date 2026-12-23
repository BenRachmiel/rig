import { describe, it, expect } from "vitest";
import { listeningHighlights } from "./listening-highlights";
import type { ListeningStats } from "./listening-api";

const point = (bucket: string, plays: number) => ({ bucket, plays, seconds: plays * 200 });
const stats = (bucket: "day" | "month", plays: number[]): Pick<ListeningStats, "bucket" | "series" | "totals"> => ({
  bucket,
  series: plays.map((p, i) => point(bucket === "day" ? `2026-12-${String(i + 1).padStart(2, "0")}` : `2026-${String(i + 1).padStart(2, "0")}`, p)),
  totals: { plays: plays.reduce((a, b) => a + b, 0), seconds: 0, artists: 0, albums: 0, songs: 0 },
});

describe("listeningHighlights (daily)", () => {
  const h = listeningHighlights(stats("day", [0, 3, 5, 0, 2, 2, 2, 0, 9]));

  it("counts active days out of the range", () => {
    expect(h.active).toEqual({ count: 6, of: 9 });
  });

  it("finds the longest run of consecutive active days", () => {
    expect(h.longestStreak).toBe(3); // 2, 2, 2
  });

  it("finds the busiest bucket", () => {
    expect(h.busiest).toEqual({ bucket: "2026-12-09", plays: 9 });
  });

  it("averages plays over active days only", () => {
    expect(h.averagePerActive).toBe(23 / 6);
  });

  it("is labelled in days", () => {
    expect(h.unit).toBe("day");
  });
});

describe("listeningHighlights (edge cases)", () => {
  it("handles a streak that runs to the end of the range", () => {
    expect(listeningHighlights(stats("day", [0, 1, 1, 1, 1])).longestStreak).toBe(4);
  });

  it("handles no plays at all", () => {
    const h = listeningHighlights(stats("day", [0, 0, 0]));
    expect(h.active).toEqual({ count: 0, of: 3 });
    expect(h.longestStreak).toBe(0);
    expect(h.busiest).toBeNull();
    expect(h.averagePerActive).toBe(0);
  });

  it("handles an empty series", () => {
    expect(listeningHighlights(stats("month", [])).busiest).toBeNull();
  });

  it("works per month for long ranges", () => {
    const h = listeningHighlights(stats("month", [10, 0, 30]));
    expect(h.unit).toBe("month");
    expect(h.active).toEqual({ count: 2, of: 3 });
    expect(h.busiest).toEqual({ bucket: "2026-03", plays: 30 });
    expect(h.longestStreak).toBe(1);
  });

  it("prefers the earliest bucket when plays tie", () => {
    expect(listeningHighlights(stats("day", [4, 4])).busiest?.bucket).toBe("2026-12-01");
  });
});
