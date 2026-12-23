import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { demoListening } from "@/lib/listening-demo";
import type { ListeningStats } from "@/lib/listening-api";
import { WrappedHero } from "./wrapped-hero";

const html = (stats: ListeningStats) => renderToStaticMarkup(<WrappedHero stats={stats} />);
const cards = (markup: string) => (markup.match(/<article/g) ?? []).length;

describe("WrappedHero", () => {
  const stats = demoListening("30d");

  it("shows every highlight for a full set of stats", () => {
    const out = html(stats);
    expect(cards(out)).toBe(7);
    for (const label of ["Time listened", "Top artist", "Top song", "Top album", "Top genre", "Peak hour", "Your albums"]) {
      expect(out).toContain(label);
    }
    expect(out).toContain(stats.topArtists[0].name);
    expect(out).toContain(stats.topSongs[0].title);
  });

  it("shows the minutes listened with thousands separators", () => {
    const out = html({ ...stats, totals: { ...stats.totals, seconds: 12480 * 60 } });
    expect(out).toContain("12,480");
  });

  it("leaves out cards it has no data for, without failing", () => {
    const out = html({ ...stats, genres: [], byHour: new Array(24).fill(0), topAlbums: stats.topAlbums.slice(0, 1) });
    expect(out).not.toContain("Top genre");
    expect(out).not.toContain("Peak hour");
    expect(out).not.toContain("Your albums");
    expect(cards(out)).toBe(4);
  });

  it("copes with no top lists at all, keeping the time card", () => {
    const out = html({ ...stats, topArtists: [], topSongs: [], topAlbums: [], genres: [], byHour: new Array(24).fill(0) });
    expect(cards(out)).toBe(1);
    expect(out).toContain("Time listened");
  });

  it("says 'play' for a single play", () => {
    const out = html({ ...stats, topArtists: [{ ...stats.topArtists[0], plays: 1 }] });
    expect(out).toContain("1 play ·");
  });

  it("gives artwork a generated placeholder and points covers at the cover endpoint", () => {
    const out = html(stats);
    expect(out).toContain("linear-gradient(135deg, oklch(");
    expect(out).toContain("/getCoverArt?id=");
  });

  it("renders for every range of the demo data", () => {
    for (const range of ["7d", "30d", "90d", "1y", "all"] as const) {
      expect(cards(html(demoListening(range)))).toBeGreaterThan(0);
    }
  });
});
