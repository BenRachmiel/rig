import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import { nextRequest } from "@/test-helpers";

vi.mock("@/lib/env", async () => (await import("@/lib/discover/test-env")).env);
vi.mock("@/lib/discover/artist-search", () => ({ searchArtists: vi.fn() }));
vi.mock("@/lib/server-helpers", () => ({ callerHeaders: async () => ({ "remote-user": "alice" }) }));
vi.mock("@/lib/preamp-scan", () => ({ askForScan: vi.fn(async () => {}) }));
vi.mock("@/lib/discover/photos", () => ({ fetchPhotos: vi.fn() }));
vi.mock("@/lib/discover/listenbrainz", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/discover/listenbrainz")>()),
  lookupArtist: vi.fn(),
  similarArtists: vi.fn(),
  topAlbums: vi.fn(),
}));

import { lookupArtist, RateLimited, similarArtists, topAlbums } from "@/lib/discover/listenbrainz";
import { fetchPhotos } from "@/lib/discover/photos";
import { askForScan } from "@/lib/preamp-scan";
import { searchArtists } from "@/lib/discover/artist-search";
import { addTrack, resetService, stateFile } from "@/lib/discover/test-env";
import { emptyState, loadState, saveState, type State } from "@/lib/discover/store";
import { db } from "@/lib/db";
import * as refresh from "./refresh/route";
import * as recommendations from "./recommendations/route";
import * as clusters from "./clusters/route";
import * as dismiss from "./dismiss/route";
import * as albums from "./albums/route";
import * as suggestions from "./suggestions/route";
import * as artistSearch from "./artist-search/route";
import * as overrides from "./overrides/route";

const lookup = vi.mocked(lookupArtist);
const similar = vi.mocked(similarArtists);
const top = vi.mocked(topAlbums);
const search = vi.mocked(searchArtists);
const photos = vi.mocked(fetchPhotos);
const row = (id: string, score = 100) => ({ artist_mbid: id, name: id, score });
const json = (method: string, body: unknown) =>
  new Request("http://localhost/api", { method, body: JSON.stringify(body) });
const saved = (): State => loadState(db());

async function seed(state: Partial<State>) {
  loadState(db());
  saveState(db(), { ...emptyState(), ...state });
}

beforeEach(() => {
  vi.resetAllMocks();
  resetService();
  photos.mockResolvedValue({ saved: 0, failed: [] });
});

describe("POST/GET /api/discover/refresh", () => {
  it("crawls the library in the background and reports the result", async () => {
    addTrack("Beach House/Bloom/01 - Myth.mp3");
    lookup.mockResolvedValue({ mbid: "m1", credit: "Beach House" });
    similar.mockResolvedValue([row("x")]);

    const res = await refresh.POST();
    expect(res.status).toBe(202);

    await vi.waitFor(async () => expect((await (await refresh.GET()).json()).running).toBe(false));
    const status = await (await refresh.GET()).json();
    expect(status).toMatchObject({
      error: null,
      result: { resolved: 1, fetched: 1, unresolved: [] },
      library: 1,
      resolved: 1,
      listsFetched: 1,
    });
    expect(saved().graph).toEqual({ m1: [row("x")] });
  });

  it("refuses a second refresh while one is running", async () => {
    addTrack("A/Album/01 - Song.mp3");
    let release!: () => void;
    lookup.mockReturnValue(new Promise((r) => (release = () => r(null))));

    expect((await refresh.POST()).status).toBe(202);
    expect((await refresh.POST()).status).toBe(409);
    expect((await (await refresh.GET()).json()).running).toBe(true);

    release();
    await vi.waitFor(async () => expect((await (await refresh.GET()).json()).running).toBe(false));
  });

  it("reports a failed refresh through the status, not as a crash", async () => {
    addTrack("A/Album/01 - Song.mp3");
    lookup.mockRejectedValue(new Error("ListenBrainz returned 503"));

    await refresh.POST();
    await vi.waitFor(async () => expect((await (await refresh.GET()).json()).running).toBe(false));
    expect(await (await refresh.GET()).json()).toMatchObject({
      error: "ListenBrainz returned 503",
      result: null,
    });
  });

  it("then fetches photos on their own, and rescans as the user who asked", async () => {
    addTrack("A/Album/01 - Song.mp3");
    lookup.mockResolvedValue({ mbid: "m1", credit: "A" });
    similar.mockResolvedValue([]);
    let release!: () => void;
    photos.mockImplementationOnce((_root, _state, _save, options) =>
      new Promise((r) => (release = () => {
        options?.onSaved?.();
        r({ saved: 1, failed: [] });
      })),
    );
    const status = async () => (await refresh.GET()).json();

    await refresh.POST();
    await vi.waitFor(async () => expect(await status()).toMatchObject({ running: false, photos: { running: true } }));
    expect(askForScan).not.toHaveBeenCalled();
    // Another refresh can run meanwhile, and its photos wait their turn
    expect((await refresh.POST()).status).toBe(202);
    await vi.waitFor(async () => expect((await status()).running).toBe(false));
    expect(photos).toHaveBeenCalledTimes(1);

    release();
    await vi.waitFor(() => expect(photos).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => expect((await status()).photos.running).toBe(false));
    expect(askForScan).toHaveBeenCalledTimes(1);
    expect(askForScan).toHaveBeenCalledWith({ "remote-user": "alice" });
  });

  it("reports what stopped the photos", async () => {
    addTrack("A/Album/01 - Song.mp3");
    lookup.mockResolvedValue(null);
    photos.mockRejectedValue(new Error("EACCES"));
    await refresh.POST();
    await vi.waitFor(async () =>
      expect(await (await refresh.GET()).json()).toMatchObject({ error: null, photos: { running: false, error: "EACCES" } }),
    );
  });

  it("answers 503 when there is no token", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", async () => ({
      ...(await import("@/lib/discover/test-env")).env,
      LISTENBRAINZ_TOKEN: undefined,
    }));
    const { POST } = await import("./refresh/route");
    const res = await POST();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain("LISTENBRAINZ_TOKEN");
    vi.doUnmock("@/lib/env");
  });
});

describe("GET /api/discover/recommendations", () => {
  const url = (q = "") => nextRequest(`http://localhost/api/discover/recommendations${q}`) as never;

  beforeEach(() =>
    seed({
      library: ["A", "B"],
      artists: { A: { mbid: "m-a", at: 1 }, B: { mbid: "m-b", at: 1 } },
      graph: { "m-a": [row("x"), row("y", 50)], "m-b": [row("z")] },
      clusters: { just_a: ["A"] },
    }),
  );

  it("recommends from the whole library by default", async () => {
    const body = await (await recommendations.GET(url())).json();
    expect(body.items.map((i: { mbid: string }) => i.mbid).sort()).toEqual(["x", "y", "z"]);
    expect(body.seeds).toBe(2);
  });

  it("recommends from one cluster", async () => {
    const body = await (await recommendations.GET(url("?cluster=just_a"))).json();
    expect(body.items.map((i: { mbid: string }) => i.mbid).sort()).toEqual(["x", "y"]);
  });

  it("404s on an unknown cluster", async () => {
    expect((await recommendations.GET(url("?cluster=nope"))).status).toBe(404);
  });

  it.each(["0", "-1", "abc", "1.5", "201"])("rejects limit=%s", async (limit) => {
    expect((await recommendations.GET(url(`?limit=${limit}`))).status).toBe(400);
  });

  it("applies the limit", async () => {
    const body = await (await recommendations.GET(url("?limit=1"))).json();
    expect(body.items).toHaveLength(1);
  });
});

describe("/api/discover/clusters", () => {
  beforeEach(() => seed({ library: ["A", "B", "C"] }));

  it("lists clusters with the library's artists", async () => {
    expect(await (await clusters.GET()).json()).toEqual({ clusters: {}, library: ["A", "B", "C"] });
  });

  it("saves clusters, de-duplicates members and persists them", async () => {
    const res = await clusters.PUT(json("PUT", { clusters: { mine: ["A", "B", "A"] } }));
    expect(res.status).toBe(200);
    expect(saved().clusters).toEqual({ mine: ["A", "B"] });
  });

  it("replaces the whole set, so a cluster can be deleted", async () => {
    await clusters.PUT(json("PUT", { clusters: { one: ["A"], two: ["B"] } }));
    await clusters.PUT(json("PUT", { clusters: { two: ["B"] } }));
    expect(saved().clusters).toEqual({ two: ["B"] });
  });

  it.each([
    ["no body", undefined],
    ["a list", { clusters: [] }],
    ["a string", { clusters: "x" }],
    ["a non-list cluster", { clusters: { x: "A" } }],
    ["non-string members", { clusters: { x: [1] } }],
    ["a blank name", { clusters: { " ": ["A"] } }],
    ["a long name", { clusters: { ["n".repeat(61)]: ["A"] } }],
  ])("rejects %s", async (_label, body) => {
    const res = await clusters.PUT(json("PUT", body));
    expect(res.status).toBe(400);
    expect(saved().clusters).toEqual({});
  });

  it("keeps a stored member whose folder has gone, so other clusters can still be saved and deleted", async () => {
    await seed({ library: ["A"], clusters: { old: ["A", "Gone"], other: ["A"] } });

    const res = await clusters.PUT(json("PUT", { clusters: { renamed: ["A", "Gone"] } }));

    expect(res.status).toBe(200);
    expect(saved().clusters).toEqual({ renamed: ["A", "Gone"] });
  });

  it("rejects members that are not in the library and names them", async () => {
    const res = await clusters.PUT(json("PUT", { clusters: { x: ["A", "Ghost"] } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Ghost");
  });
});

describe("/api/discover/dismiss", () => {
  beforeEach(() => seed({}));

  it("records a dismissal once", async () => {
    await dismiss.POST(json("POST", { mbid: "x" }));
    const res = await dismiss.POST(json("POST", { mbid: "x" }));
    expect((await res.json()).dismissed).toEqual(["x"]);
    expect(saved().dismissed).toEqual(["x"]);
  });

  it("undoes a dismissal", async () => {
    await dismiss.POST(json("POST", { mbid: "x" }));
    await dismiss.POST(json("POST", { mbid: "y" }));
    await dismiss.DELETE(json("DELETE", { mbid: "x" }));
    expect(saved().dismissed).toEqual(["y"]);
  });

  it.each([undefined, {}, { mbid: "" }, { mbid: 5 }])("rejects body %j", async (body) => {
    expect((await dismiss.POST(json("POST", body))).status).toBe(400);
    expect((await dismiss.DELETE(json("DELETE", body))).status).toBe(400);
  });

  it("hides a dismissed artist from recommendations", async () => {
    await seed({
      library: ["A"],
      artists: { A: { mbid: "m-a", at: 1 } },
      graph: { "m-a": [row("x"), row("y")] },
    });
    await dismiss.POST(json("POST", { mbid: "x" }));
    const body = await (
      await recommendations.GET(nextRequest("http://localhost/api/discover/recommendations") as never)
    ).json();
    expect(body.items.map((i: { mbid: string }) => i.mbid)).toEqual(["y"]);
  });

  it("keeps the state file valid under concurrent writes", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => dismiss.POST(json("POST", { mbid: `m${i}` }))),
    );
    expect(saved().dismissed).toHaveLength(20);
  });
});

describe("GET /api/discover/albums", () => {
  const MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";
  const url = (mbid = MBID) => nextRequest(`http://localhost/api/discover/albums?mbid=${mbid}`) as never;
  const album = { mbid: "g1", name: "OK Computer", year: "1997", listens: 5 };

  beforeEach(() => seed({}));

  it("returns the artist's top albums and remembers them on disk", async () => {
    top.mockResolvedValue([album]);
    const res = await albums.GET(url());
    expect(await res.json()).toEqual({ albums: [album] });
    expect(top).toHaveBeenCalledWith("tok", MBID);
    expect(saved().albums[MBID].items).toEqual([album]);
  });

  it("serves a fresh cached answer without asking ListenBrainz again", async () => {
    top.mockResolvedValue([album]);
    await albums.GET(url());
    await albums.GET(url());
    expect(top).toHaveBeenCalledTimes(1);
  });

  it("asks again once the cached answer has gone stale", async () => {
    await seed({ albums: { [MBID]: { at: Date.now() - 31 * 24 * 3600 * 1000, items: [] } } });
    top.mockResolvedValue([album]);
    expect((await (await albums.GET(url())).json()).albums).toEqual([album]);
    expect(top).toHaveBeenCalledTimes(1);
  });

  it.each(["", "nope", "a74b1b7f-71a5-4011-9441-d0b5e412271", `${MBID}/../x`])("rejects mbid %j", async (mbid) => {
    expect((await albums.GET(url(mbid))).status).toBe(400);
    expect(top).not.toHaveBeenCalled();
  });

  it("answers 502 with the reason when ListenBrainz fails, and caches nothing", async () => {
    top.mockRejectedValue(new Error("ListenBrainz returned 503"));
    const res = await albums.GET(url());
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("ListenBrainz returned 503");
    expect(saved().albums).toEqual({});
  });

  it("answers 429 with Retry-After when ListenBrainz is throttling, and caches nothing", async () => {
    top.mockRejectedValue(new RateLimited());
    const res = await albums.GET(url());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect((await res.json()).error).toContain("rate limiting");
    expect(saved().albums).toEqual({});
  });

  it("answers 503 when there is no token", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", async () => ({
      ...(await import("@/lib/discover/test-env")).env,
      LISTENBRAINZ_TOKEN: undefined,
    }));
    const { GET } = await import("./albums/route");
    expect((await GET(url())).status).toBe(503);
    vi.doUnmock("@/lib/env");
  });
});

const sreq = (q: string) => nextRequest(`http://localhost/api/discover/suggestions${q}`) as never;

describe("GET /api/discover/suggestions", () => {
  it("returns clusters found among the library's artists", async () => {
    const list = (...ids: string[]) => ids.map((id) => row(id));
    const artists: State["artists"] = {};
    const graph: State["graph"] = {};
    const library: string[] = [];
    for (const [scene, shared] of [["a", ["x1", "x2", "x3"]], ["b", ["y1", "y2", "y3"]]] as const) {
      for (let i = 0; i < 3; i++) {
        const name = `${scene}${i}`;
        library.push(name);
        artists[name] = { mbid: `m-${name}`, at: 1 };
        graph[`m-${name}`] = [...list(...shared), row(`own-${name}`, 10)];
      }
    }
    await seed({ library, artists, graph });

    const body = await (await suggestions.GET(sreq(""))).json();
    expect(body.suggestions.map((s: { members: string[] }) => [...s.members].sort())).toEqual([
      ["a0", "a1", "a2"],
      ["b0", "b1", "b2"],
    ]);
  });

  it("returns an empty list before anything has been fetched", async () => {
    await seed({ library: ["A"] });
    expect(await (await suggestions.GET(sreq(""))).json()).toEqual({ suggestions: [], linkage: 0.13 });
  });

  describe("with options", () => {
    beforeEach(async () => {
      const artists: State["artists"] = {};
      const graph: State["graph"] = {};
      const library: string[] = [];
      for (const [scene, shared] of [["a", ["x1", "x2", "x3"]], ["b", ["y1", "y2", "y3"]]] as const) {
        for (let i = 0; i < 3; i++) {
          const name = `${scene}${i}`;
          library.push(name);
          artists[name] = { mbid: `m-${name}`, at: 1 };
          graph[`m-${name}`] = [...shared.map((id) => row(id)), row(`own-${name}`, 10)];
        }
      }
      await seed({ library, artists, graph });
    });

    const names = async (q: string) =>
      (await (await suggestions.GET(sreq(q))).json()).suggestions.map((s: { members: string[] }) => [...s.members].sort());

    it("reports the linkage it used, the default when none is given", async () => {
      expect((await (await suggestions.GET(sreq(""))).json()).linkage).toBe(0.13);
      expect((await (await suggestions.GET(sreq("?linkage=0.07"))).json()).linkage).toBe(0.07);
    });

    it("leaves out artists named in skip", async () => {
      expect(await names("?skip=a0&skip=a1&skip=a2")).toEqual([["b0", "b1", "b2"]]);
    });

    it("merges weakly related groups at a lower linkage", async () => {
      // Both scenes share "z" (similarity about 0.08: apart by default, together when loosened); other lists keep its IDF above zero.
      const artists: State["artists"] = {};
      const graph: State["graph"] = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`bg${i}`, [row(`only-${i}`)]]));
      const library: string[] = [];
      for (const [scene, shared] of [["a", ["x1", "x2", "x3"]], ["b", ["y1", "y2", "y3"]]] as const) {
        for (let i = 0; i < 3; i++) {
          const name = `${scene}${i}`;
          library.push(name);
          artists[name] = { mbid: `m-${name}`, at: 1 };
          graph[`m-${name}`] = [...shared.map((id) => row(id)), row("z")];
        }
      }
      await seed({ library, artists, graph });

      expect(await names("")).toHaveLength(2);
      expect(await names("?linkage=0.02")).toHaveLength(1);
    });

    it.each(["abc", "0", "0.01", "0.51", "-1", "NaN"])("rejects linkage=%s", async (value) => {
      expect((await suggestions.GET(sreq(`?linkage=${value}`))).status).toBe(400);
    });

    it("rejects an unreasonable number of skipped artists", async () => {
      const many = Array.from({ length: 501 }, (_, i) => `skip=x${i}`).join("&");
      expect((await suggestions.GET(sreq(`?${many}`))).status).toBe(400);
    });
  });
});

describe("GET /api/discover/dismissed and unmatched artists", () => {
  it("lists dismissed artists by name, and a restore removes one", async () => {
    await seed({
      dismissed: ["m1", "m2"],
      graph: { s: [{ artist_mbid: "m1", name: "Nirvana", score: 1 }, { artist_mbid: "m2", name: "Queen", score: 1 }] },
    });
    expect((await (await dismiss.GET()).json()).dismissed).toEqual([
      { mbid: "m1", name: "Nirvana" },
      { mbid: "m2", name: "Queen" },
    ]);
    await dismiss.DELETE(json("DELETE", { mbid: "m1" }));
    expect((await (await dismiss.GET()).json()).dismissed).toEqual([{ mbid: "m2", name: "Queen" }]);
  });

  it("reports library artists without a match alongside the refresh state", async () => {
    await seed({
      library: ["Beach House", "Anri"],
      artists: { "Beach House": { mbid: "m1", at: 1 }, Anri: { mbid: null, at: 1 } },
    });
    const body = await (await refresh.GET()).json();
    expect(body.unmatched).toEqual(["Anri"]);
    expect(body.resolved).toBe(1);
  });
});

describe("GET /api/discover/artist-search", () => {
  const url = (q: string) => nextRequest(`http://localhost/api/discover/artist-search${q}`) as never;
  const candidate = { mbid: "m1", name: "Anri", disambiguation: "Japanese singer", type: "Person", country: "JP", begin: "1961" };

  it("returns candidates for a name", async () => {
    search.mockResolvedValue([candidate]);
    const res = await artistSearch.GET(url("?name=Anri"));
    expect(await res.json()).toEqual({ candidates: [candidate] });
    expect(search).toHaveBeenCalledWith("Anri");
  });

  it.each(["", "?name=", "?name=%20%20", `?name=${"x".repeat(121)}`])("rejects %j", async (q) => {
    expect((await artistSearch.GET(url(q))).status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it("answers 502 with the reason when MusicBrainz fails", async () => {
    search.mockRejectedValue(new Error("MusicBrainz returned 503"));
    const res = await artistSearch.GET(url("?name=Anri"));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("MusicBrainz returned 503");
  });
});

describe("/api/discover/overrides", () => {
  const MBID = "a74b1b7f-71a5-4011-9441-d0b5e4122711";

  beforeEach(() =>
    seed({ library: ["Anri", "Beach House"], artists: { Anri: { mbid: null, at: 1 }, "Beach House": { mbid: "m", at: 1 } } }),
  );

  it("matches an artist by hand, persists it, and it stops being unmatched", async () => {
    const res = await overrides.PUT(json("PUT", { artist: "Anri", mbid: MBID }));
    expect((await res.json()).overrides).toEqual({ Anri: MBID });
    expect(saved().overrides).toEqual({ Anri: MBID });
    const state = await (await refresh.GET()).json();
    expect(state.unmatched).toEqual([]);
    expect(state.overrides).toEqual({ Anri: MBID });
  });

  it("goes back to the automatic match on DELETE", async () => {
    await overrides.PUT(json("PUT", { artist: "Anri", mbid: MBID }));
    await overrides.DELETE(json("DELETE", { artist: "Anri" }));
    expect(saved().overrides).toEqual({});
    expect((await (await refresh.GET()).json()).unmatched).toEqual(["Anri"]);
  });

  it("is happy to remove an override that is not there", async () => {
    expect((await overrides.DELETE(json("DELETE", { artist: "Anri" }))).status).toBe(200);
  });

  it.each([
    ["no body", undefined],
    ["a missing mbid", { artist: "Anri" }],
    ["a malformed mbid", { artist: "Anri", mbid: "not-an-id" }],
    ["a non-string artist", { artist: 5, mbid: MBID }],
  ])("rejects %s", async (_label, body) => {
    expect((await overrides.PUT(json("PUT", body))).status).toBe(400);
    expect(saved().overrides).toEqual({});
  });

  it("rejects an artist that is not in the library", async () => {
    const res = await overrides.PUT(json("PUT", { artist: "Ghost", mbid: MBID }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Ghost");
  });

  it("rejects a DELETE without an artist", async () => {
    expect((await overrides.DELETE(json("DELETE", {}))).status).toBe(400);
  });
});

describe("a corrupt state file", () => {
  it("is reported with its reason by the routes the page loads from", async () => {
    fs.writeFileSync(stateFile, "{not json");
    const request = nextRequest("http://localhost/api/discover/recommendations") as never;

    for (const res of [await refresh.GET(), await clusters.GET(), await recommendations.GET(request)]) {
      expect(res.status).toBe(500);
      expect((await res.json()).error).toContain("Cannot read rig's database");
    }
  });
});
