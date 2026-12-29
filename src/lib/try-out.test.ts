import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pickTryOut } from "./try-out";

/** Albums by artist. */
let library: Record<string, string[]>;
/** Folders of similar artists, by artist; null fails. */
let similar: Record<string, (string | undefined)[] | null>;
let played: string[];
let asked: string[];

beforeEach(() => {
  asked = [];
  played = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const { pathname, searchParams } = new URL(url, "http://rig");
    const call = pathname.split("/").at(-1)!;
    asked.push(call);
    if (call === "similar") {
      const folders = similar[searchParams.get("artist")!];
      if (folders === null) return Response.json({ error: "down" }, { status: 500 });
      return Response.json({ similar: (folders ?? []).map((folder) => ({ mbid: "m", name: folder ?? "Not here", folder })) });
    }
    const id = searchParams.get("id")!;
    const offset = Number(searchParams.get("offset"));
    return Response.json({
      "subsonic-response": {
        getArtists: { artists: { index: [{ artist: Object.keys(library).map((name) => ({ id: name, name })) }] } },
        getArtist: { artist: { id, name: id, album: library[id]?.map((name) => ({ id: name, name, artist: id })) } },
        getAlbumList2: { albumList2: { album: played.slice(offset, offset + Number(searchParams.get("size"))).map((name) => ({ id: name })) } },
      }[call],
    });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("picks an album nothing was played of, by an artist like the top ones", async () => {
  library = { Cinder: ["Heard", "Unheard"], Ferrous: ["Rust"] };
  similar = { ferrous: ["Cinder"], Cobalt: ["Ferrous"] };
  played = [...Array.from({ length: 500 }, (_, i) => `other ${i}`), "Heard"];
  for (let i = 0; i < 10; i++) expect(await pickTryOut(["ferrous", "Cobalt"])).toMatchObject({ id: "Unheard", artist: "Cinder" });
});

it("finds nothing when all was heard, or the library has nobody alike", async () => {
  library = { Cinder: ["Heard"] };
  similar = { Ferrous: ["Cinder", undefined] };
  played = ["Heard"];
  expect(await pickTryOut(["Ferrous"])).toBeNull();
  expect(await pickTryOut(["Nobody"])).toBeNull();
});

it("does without an artist who cannot be looked up", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  library = { Cinder: ["Unheard"] };
  similar = { Ferrous: null, Cobalt: ["Cinder"] };
  expect(await pickTryOut(["Ferrous", "Cobalt"])).toMatchObject({ id: "Unheard" });
  expect(warn).toHaveBeenCalledOnce();
});

it("asks for the artists once, and gives up after a few", async () => {
  const names = Array.from({ length: 20 }, (_, i) => `Artist ${i}`);
  library = Object.fromEntries(names.map((name) => [name, ["Heard"]]));
  similar = { Ferrous: names };
  played = ["Heard"];
  expect(await pickTryOut(["Ferrous"])).toBeNull();
  expect(asked.filter((call) => call === "getArtists")).toHaveLength(1);
  expect(asked.filter((call) => call === "getArtist")).toHaveLength(5);
});
