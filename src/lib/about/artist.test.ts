import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyState, type State } from "@/lib/discover/store";

let state: State;
const persist = vi.hoisted(() => vi.fn());
vi.mock("@/lib/discover/service", () => ({ getState: async () => state, persist }));

import { findAlbum, findArtist } from "./artist";

const asked: string[] = [];
beforeEach(() => {
  state = emptyState();
  asked.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (url.includes("artist?query")) return Response.json({ artists: [{ id: "found", name: "Solo" }] });
    return Response.json({ relations: [] });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("findArtist", () => {
  it("records its match and the links where Discover keeps them", async () => {
    await expect(findArtist("Solo", [], { pauseMs: 0 })).resolves.toEqual({ entity: "artist", mbid: "found", article: null });
    expect(state.artists.Solo.mbid).toBe("found");
    expect(state.links.found.relations).toEqual([]);
    expect(persist).toHaveBeenCalled();
  });

  it("asks nothing of MusicBrainz that is already held, until a renewal", async () => {
    state.overrides.Solo = "by-hand";
    state.links["by-hand"] = { at: Date.now(), relations: [] };
    await findArtist("Solo", [], { pauseMs: 0 });
    expect(asked).toEqual([]);
    await findArtist("Solo", [], { pauseMs: 0, renewal: true });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("/artist/by-hand?");
  });

  it("records no miss, which would stop Discover looking for a month", async () => {
    await expect(findArtist("Nobody", [], { pauseMs: 0 })).resolves.toBeNull();
    expect(state.artists).toEqual({});
  });
});

describe("findAlbum", () => {
  it("uses an album Discover has listed without searching, and keeps its links", async () => {
    state.artists.Solo = { mbid: "m", at: 0 };
    state.albums.m = { at: 0, items: [{ mbid: "rg", name: "Debut", year: "2000", listens: 1 }] };
    await expect(findAlbum("Solo", "debut", { pauseMs: 0 })).resolves.toMatchObject({ entity: "release-group", mbid: "rg" });
    expect(asked).toHaveLength(1);
    expect(state.links.rg.relations).toEqual([]);
  });
});
