import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArtistsList } from "./artists-list";
import type { LibraryEntry } from "@/types/api";

const artists = [{ name: "Björk" }, { name: "Portishead" }] as LibraryEntry[];
const html = (list: LibraryEntry[] | null, filter = "") => renderToStaticMarkup(<ArtistsList artists={list} filter={filter} />);

describe("ArtistsList", () => {
  it("filters by part of a name, in any case", () => {
    expect(html(artists, " HEAD ")).toContain("Portishead");
    expect(html(artists, " HEAD ")).not.toContain("Björk");
  });

  it("tells loading, empty and no match apart", () => {
    expect(html(null)).toContain("aria-busy");
    expect(html([])).toContain("No artists yet");
    expect(html(artists, "zz")).toContain("No artist matches");
  });
});
