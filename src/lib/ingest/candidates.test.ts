import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCandidates, guessAlbum } from "./candidates";
import { folder, track } from "./fixtures";
import type { Candidate } from "./types";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("guessAlbum", () => {
  const guess = (path: string, tags = {}) => guessAlbum(folder("F1", path, [track("T1", "a.mp3", 1, tags)]));

  it("believes the tags first", () => {
    expect(guess("whatever", { artist: "A feat. B", albumArtist: "A", album: "X" })).toEqual({ artist: "A", album: "X" });
  });

  it("reads folder names", () => {
    expect(guess("The Doors - The Doors (1967)")).toEqual({ artist: "The Doors", album: "The Doors" });
    expect(guess("1987 - Solitude Standing")).toEqual({ artist: null, album: "Solitude Standing" });
    expect(guess("Something-Anything (1972)/CD1")).toEqual({ artist: null, album: "Something-Anything" });
    expect(guess("[1994]")).toEqual({ artist: null, album: "[1994]" });
  });
});

describe("addCandidates", () => {
  const group = { id: "g", title: "Album", score: 100, "primary-type": "Album", "first-release-date": "1979-10-19" };
  const release = (titles: string[], format = "CD") => ({
    "artist-credit": [{ name: "A", joinphrase: " & " }, { name: "B" }],
    media: [{ format, tracks: titles.map((title) => ({ title, length: 61_000 })) }],
  });
  const lookUp = async (known: Candidate[], album: string) => {
    const done = addCandidates(known, { artist: "A", album }, async () => false, new AbortController().signal);
    await Promise.all([vi.runAllTimersAsync(), done]);
    return done;
  };

  it("lists the usual editions, waits out a busy server and does not repeat an album", async () => {
    let busy = 2;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (busy-- > 0) return new Response("", { status: 503 });
      if (url.includes("/release-group?")) return Response.json({ "release-groups": [group] });
      return Response.json({ releases: [release(["1", "2", "bonus"]), release(["1", "2"]), release(["1", "2"]), release(["x"], "DVD")] });
    }));
    const known: Candidate[] = [];
    expect(await lookUp(known, "Album")).toBe(2);
    expect(known.map((c) => [c.id, c.tracks.length])).toEqual([["R1", 2], ["R2", 3]]);
    expect(known[0]).toMatchObject({ artist: "A & B", year: "1979", tracks: [{ position: "1-1", sec: 61 }, { position: "1-2" }] });
    expect(await lookUp(known, "Album")).toBe(0);
  });

  it("gives up on other errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    const failed = addCandidates([], { artist: null, album: "Other" }, async () => false, new AbortController().signal);
    await Promise.all([expect(failed).rejects.toThrow("400"), vi.runAllTimersAsync()]);
  });
});
