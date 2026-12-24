import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArtistsList } from "./artists-list";
import type { LibraryEntry } from "@/types/api";

const artists = [{ name: "Björk" }, { name: "Portishead" }] as LibraryEntry[];
const html = (list: LibraryEntry[] | null, filter = "", photos = new Map<string, string>()) =>
  renderToStaticMarkup(<ArtistsList artists={list} filter={filter} photos={photos} />);

describe("ArtistsList", () => {
  it("filters by part of a name, in any case", () => {
    expect(html(artists, " HEAD ")).toContain("Portishead");
    expect(html(artists, " HEAD ")).not.toContain("Björk");
  });

  it("shows the photo of an artist who has one", () => {
    const shown = html(artists, "", new Map([["Björk", "ar-1"]]));
    expect(shown.match(/<img/g)).toHaveLength(1);
    expect(shown).toContain("getCoverArt?id=ar-1&amp;");
    expect(shown).toContain("Portishead");
  });

  it("tells loading, empty and no match apart", () => {
    expect(html(null)).toContain("aria-busy");
    expect(html([])).toContain("No artists yet");
    expect(html(artists, "zz")).toContain("No artist matches");
  });
});
