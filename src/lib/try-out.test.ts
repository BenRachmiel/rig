import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reverbApi } from "@/lib/reverb-api";
import type { AlbumSummary, AlbumWithSongsID3 } from "@/types/api";
import { pickTryOut } from "./try-out";

/** Album -> its songs, by artist. */
let library: Record<string, Record<string, string[]>>;
let similar: Record<string, { name: string; folder?: string }[]>;
let played: string[];

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url, "http://rig");
    return Response.json(
      pathname === "/api/preamp/playcounts"
        ? { counts: played.map((songId) => ({ songId, plays: 1 })) }
        : { similar: similar[searchParams.get("artist")!] ?? [] },
    );
  });
  vi.spyOn(reverbApi, "findArtist").mockImplementation(async (artist) =>
    library[artist] ? { id: artist, name: artist, album: Object.keys(library[artist]).map((id) => ({ id, name: id, artist }) as AlbumSummary) } as never : null,
  );
  vi.spyOn(reverbApi, "getAlbum").mockImplementation(async (id) =>
    ({ song: Object.values(library).flatMap((albums) => albums[id] ?? []).map((song) => ({ id: song })) }) as AlbumWithSongsID3,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("picks an album nothing was played of, by an artist like the top ones", async () => {
  library = { Cinder: { Heard: ["1", "2"], Unheard: ["3"] }, Ferrous: { Rust: ["4"] } };
  similar = { Ferrous: [{ name: "Cinder", folder: "Cinder" }], Cobalt: [{ name: "Ferrous", folder: "Ferrous" }] };
  played = ["2"];
  for (let i = 0; i < 10; i++) expect(await pickTryOut(["Ferrous", "Cobalt"])).toMatchObject({ id: "Unheard", artist: "Cinder" });
});

it("finds nothing when all was heard, or the library has nobody alike", async () => {
  library = { Cinder: { Heard: ["1"] } };
  similar = { Ferrous: [{ name: "Cinder", folder: "Cinder" }, { name: "Not here" }] };
  played = ["1"];
  expect(await pickTryOut(["Ferrous"])).toBeNull();
  expect(await pickTryOut(["Nobody"])).toBeNull();
});
