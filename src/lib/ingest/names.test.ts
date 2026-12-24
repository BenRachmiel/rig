import { describe, expect, it } from "vitest";
import { albumFolder, namedAfter, trackFile } from "./names";

describe("names on disk", () => {
  it("replaces only slashes", () => {
    expect(albumFolder("Jeff Rosenstock", "WORRY.")).toBe("Jeff Rosenstock/WORRY.");
    expect(albumFolder("AC/DC", "Who Made Who?")).toBe("AC-DC/Who Made Who?");
    expect(trackFile("1-4", "Medley: A / B", 1)).toBe("04 - Medley: A - B.mp3");
    expect(trackFile("2-11", "Song", 2)).toBe("2-11 - Song.mp3");
  });

  it("refuses names that would leave the folder", () => {
    for (const name of ["", " ", ".", ".."]) expect(() => albumFolder("A", name)).toThrow("cannot be used");
  });
});

describe("namedAfter", () => {
  const torpedoes = ["Tom Petty and the Heartbreakers", "Damn the Torpedoes", "1979"] as const;

  it("sees through years, brackets and editions", () => {
    expect(namedAfter("[1979] Damn the Torpedoes [CD] [Mobile Fidelity Sound Lab UDCD 551]", ...torpedoes)).toBe("yes");
    expect(namedAfter("1979 - Damn the Torpedoes", ...torpedoes)).toBe("yes");
    expect(namedAfter("Tom Petty and the Heartbreakers - Damn The Torpedoes", ...torpedoes)).toBe("yes");
    expect(namedAfter("Damn the Torpedoes Live", ...torpedoes)).toBe("no");
  });

  it("does not take another year for the same album", () => {
    expect(namedAfter("1977 - Peter Gabriel", "Peter Gabriel", "Peter Gabriel", "1980")).toBe("other-year");
    expect(namedAfter("1980 - Peter Gabriel", "Peter Gabriel", "Peter Gabriel", "1980")).toBe("yes");
  });

  it("copes with an album named after a year", () => {
    expect(namedAfter("1989", "Taylor Swift", "1989", "2014")).toBe("yes");
    expect(namedAfter("1984", "Taylor Swift", "1989", "2014")).toBe("no");
  });
});
