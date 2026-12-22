import { describe, it, expect } from "vitest";
import { bandcampSearchUrl, musicBrainzReleaseGroupUrl, rymSearchUrl } from "./links";

const term = (url: string, key: string) => new URL(url).searchParams.get(key);

describe("rymSearchUrl", () => {
  it("searches releases for artist and album together", () => {
    const url = rymSearchUrl("Radiohead", "OK Computer");
    expect(url.startsWith("https://rateyourmusic.com/search?")).toBe(true);
    expect(term(url, "searchterm")).toBe("Radiohead OK Computer");
    expect(term(url, "searchtype")).toBe("l");
  });

  it("searches artists when there is no album", () => {
    const url = rymSearchUrl("Radiohead");
    expect(term(url, "searchterm")).toBe("Radiohead");
    expect(term(url, "searchtype")).toBe("a");
  });

  it("keeps awkward characters intact through the encoding", () => {
    const url = rymSearchUrl("Sigur Rós", "Ágætis byrjun & more? #1+");
    expect(term(url, "searchterm")).toBe("Sigur Rós Ágætis byrjun & more? #1+");
    expect(url).not.toContain(" ");
  });
});

describe("bandcampSearchUrl", () => {
  it("searches artist and album together", () => {
    const url = bandcampSearchUrl("Weyes Blood", "Titanic Rising");
    expect(url.startsWith("https://bandcamp.com/search?")).toBe(true);
    expect(term(url, "q")).toBe("Weyes Blood Titanic Rising");
  });

  it("searches the artist alone", () => {
    expect(term(bandcampSearchUrl("Can"), "q")).toBe("Can");
  });
});

describe("musicBrainzReleaseGroupUrl", () => {
  it("links the release group page", () => {
    expect(musicBrainzReleaseGroupUrl("6e335887-60ba-38f0-95af-fae7774336bf")).toBe(
      "https://musicbrainz.org/release-group/6e335887-60ba-38f0-95af-fae7774336bf",
    );
  });
});
