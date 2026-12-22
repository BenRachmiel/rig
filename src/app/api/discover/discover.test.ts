import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import { nextRequest } from "@/test-helpers";

vi.mock("@/lib/env", async () => (await import("@/lib/discover/test-env")).env);
vi.mock("@/lib/discover/listenbrainz", () => ({ lookupArtist: vi.fn(), similarArtists: vi.fn() }));

import { lookupArtist, similarArtists } from "@/lib/discover/listenbrainz";
import { addTrack, resetService, stateFile } from "@/lib/discover/test-env";
import { emptyState, saveState, type State } from "@/lib/discover/store";
import * as refresh from "./refresh/route";
import * as recommendations from "./recommendations/route";
import * as clusters from "./clusters/route";
import * as dismiss from "./dismiss/route";

const lookup = vi.mocked(lookupArtist);
const similar = vi.mocked(similarArtists);
const row = (id: string, score = 100) => ({ artist_mbid: id, name: id, score });
const json = (method: string, body: unknown) =>
  new Request("http://localhost/api", { method, body: JSON.stringify(body) });
const saved = (): State => JSON.parse(fs.readFileSync(stateFile, "utf8"));

async function seed(state: Partial<State>) {
  await saveState(stateFile, { ...emptyState(), ...state });
}

beforeEach(() => {
  vi.resetAllMocks();
  resetService();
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
