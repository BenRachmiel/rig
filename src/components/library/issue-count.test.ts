import { describe, it, expect } from "vitest";
import { issueCount } from "./issue-panel";
import type { Stats } from "@/types/api";

const clean: Stats = {
  artists: 1, albums: 2, songs: 20, albums_missing_art: 0, songs_unknown_artist: 0, songs_no_genre: 0,
  songs_no_year: 0, songs_zero_duration: 0, albums_no_year: 0, albums_no_genre: 0, albums_missing_lyrics: 0,
};

describe("issueCount", () => {
  it("leaves missing lyrics out", () => {
    expect(issueCount({ ...clean, albums_missing_lyrics: 9 })).toBe(0);
  });

  it("counts an album's missing year or genre once, not again for each of its songs", () => {
    expect(issueCount({ ...clean, albums_no_year: 1, songs_no_year: 10, albums_no_genre: 1, songs_no_genre: 10 })).toBe(2);
  });

  it("still counts songs when no album as a whole lacks it", () => {
    expect(issueCount({ ...clean, songs_no_genre: 3 })).toBe(3);
  });

  it("adds the other gaps", () => {
    expect(issueCount({ ...clean, albums_missing_art: 1, songs_unknown_artist: 2, songs_zero_duration: 3 })).toBe(6);
  });
});
