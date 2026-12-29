import fs from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/lib/db";
import { releasesHeld, releasesNamed } from "@/lib/about/releases";
import { nextRequest } from "@/test-helpers";
import { getState } from "@/lib/discover/service";
import { isKeptUp, start, statusOf, stop, type Run } from "./registry";
import { each, libraryChanged } from "./runners";

const root = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/runners-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: root + "/data", MUSIC_DIR: root + "/music", INGEST_DIR: "_in", PREAMP_ADMIN_URL: "http://preamp", LISTENBRAINZ_TOKEN: "" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-user": "alice" }) }));
vi.mock("@/lib/musicbrainz", async (original) => {
  const mb = await original<typeof import("@/lib/musicbrainz")>();
  return { ...mb, fetchMusicBrainzInTurn: (url: string, turn: object) => asked(url, turn) };
});
import { DELETE, GET, POST } from "@/app/api/runners/route";

const asked = vi.fn<(url: string, turn: object) => Promise<unknown>>(async (url) => answers.find(([part]) => url.includes(part))?.[1] ?? {});
/** What MusicBrainz says, by a part of the URL. */
const answers: [string, unknown][] = [
  ["/release-group?query=", { "release-groups": [{ id: "rg", title: "Debut", "primary-type": "Album", "artist-credit": [{ name: "Band", artist: { id: "b", name: "Band" } }] }] }],
  ["/release?query=", { releases: [{ id: "r", title: "Debut", date: "1999-01-02" }] }],
  ["/release?release-group=", { releases: [{ id: "r", date: "1999" }] }],
];

const reset = () => {
  closeDb();
  delete (globalThis as { __jobs?: unknown }).__jobs;
  delete (globalThis as { __discover?: unknown }).__discover;
};
/** Photos leave a second between artists. */
const ended = (id: string) => vi.waitFor(() => expect(statusOf(id).running).toBe(false), { timeout: 4000 });
const call = (handler: (r: Request) => Promise<Response>, id: unknown, mode?: string) =>
  handler(nextRequest("http://rig/api/runners", { method: "POST", body: JSON.stringify({ id, mode }) }));

beforeEach(async () => {
  asked.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await fs.mkdir(root + "/music/Band/Debut", { recursive: true });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  reset();
  await fs.rm(root, { recursive: true, force: true });
});

describe("a job", () => {
  it("runs once at a time, and once more after when that was asked for", async () => {
    let finish!: () => void;
    const work = vi.fn(() => new Promise<string>((r) => { finish = () => r("ok"); }));
    expect(start("x", {}, work)).toBe("started");
    await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(1));
    expect(start("x", {}, work, { queue: true })).toBe("busy");
    finish();
    await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(2));
    finish();
    await ended("x");
    expect(statusOf("x")).toMatchObject({ result: "ok", error: null });
  });

  it("remembers over a restart how it ended, or that it did not", async () => {
    start("done", {}, async () => ({ checked: 3 }));
    await ended("done");
    start("cut", {}, () => new Promise(() => {}));
    reset();
    expect(statusOf("done")).toMatchObject({ running: false, result: { checked: 3 }, at: expect.any(Number) });
    expect(statusOf("cut")).toMatchObject({ running: false, error: expect.stringContaining("Interrupted") });
    expect(isKeptUp("cut")).toBe(true);
    expect(isKeptUp("never")).toBe(false);
  });

  it("goes on when how it went cannot be written down", async () => {
    let finish!: () => void;
    const work = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    db().exec("PRAGMA query_only = 1");
    expect(start("x", {}, work)).toBe("started");
    await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(1));
    start("x", {}, work, { queue: true });
    finish();
    await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(2));
  });

  it("stops when told to, and is then left alone", async () => {
    start("x", {}, ({ signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason))));
    await Promise.resolve();
    stop("x");
    await ended("x");
    expect(statusOf("x").error).toBe("Stopped");
    expect(isKeptUp("x")).toBe(false);
  });
});

describe("each", () => {
  const run = (): Run => ({ user: {}, signal: new AbortController().signal, progress: vi.fn() });

  it("goes on past a failure, and gives up when nothing works", async () => {
    const work = vi.fn(async (n: number) => { if (n % 2) throw new Error(`no ${n}`); });
    expect(await each([1, 2, 3, 4], run(), work)).toEqual({ checked: 4, failed: 2, firstError: "no 1" });
    const down = vi.fn(async () => { throw new Error("down"); });
    await expect(each(Array(20).fill(0), run(), down)).rejects.toThrow("down");
    expect(down).toHaveBeenCalledTimes(5);
  });
});

describe("the runners", () => {
  it("look up artists and albums behind everyone else, and ask nothing twice", async () => {
    for (const id of ["artists", "albums"]) {
      expect((await call(POST, id)).status).toBe(202);
      await ended(id);
      expect(statusOf(id)).toMatchObject({ error: null, result: { checked: 1, failed: 0 } });
    }
    expect(asked.mock.calls.every(([, turn]) => (turn as { order: number }).order === 0)).toBe(true);
    expect(db().prepare("SELECT artist, album, release_group FROM album_match").all()).toMatchObject([{ artist: "Band", album: "Debut", release_group: "rg" }]);
    const before = asked.mock.calls.length;
    for (const id of ["artists", "albums"]) {
      await call(POST, id);
      await ended(id);
    }
    expect(asked).toHaveBeenCalledTimes(before);
  });

  it("find fixes for the albums preamp says lack something, as the admin who asked", async () => {
    const preamp = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ items: [{ artist: "Band", name: "Debut" }], total: 1 }));
    vi.stubGlobal("fetch", preamp);
    await call(POST, "fixes");
    await ended("fixes");
    // In three lists, but one album
    expect(statusOf("fixes")).toMatchObject({ error: null, result: { checked: 1, failed: 0 } });
    expect(preamp.mock.calls[0][1].headers).toMatchObject({ "remote-user": "alice" });
  });

  const issue = (artist: string, name: string) => vi.stubGlobal("fetch", async () => Response.json({ items: [{ artist, name }], total: 1 }));
  const run = async (id: string, mode?: string) => {
    expect((await call(POST, id, mode)).status).toBe(202);
    await ended(id);
  };
  const urls = () => asked.mock.calls.map(([url]) => url);

  it("fill gaps by asking again only after a miss, and refresh all by asking for everything", async () => {
    await run("albums");
    // The album has a match, its artist none
    asked.mockClear();
    await run("albums", "gaps");
    expect(urls().filter((u) => u.includes("/release-group?query=") || u.includes("/release?release-group="))).toEqual([]);
    asked.mockClear();
    await run("albums", "all");
    expect(urls()).toContainEqual(expect.stringContaining("/release?release-group="));
    expect(statusOf("albums").result).toMatchObject({ failed: 0 });
  });

  it("count a refresh that fails, though the old answer is kept", async () => {
    await run("albums");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    asked.mockRejectedValue(new Error("busy"));
    await run("albums", "all");
    expect(statusOf("albums").result).toMatchObject({ failed: 1 });
    asked.mockImplementation(async (url) => answers.find(([part]) => url.includes(part))?.[1] ?? {});
  });

  it("find fixes among the releases of the group an album is matched to, also after a search by name", async () => {
    // Tags may hold what a folder name cannot
    issue("Band", "Debut?");
    await run("fixes");
    await run("albums");
    asked.mockClear();
    await run("fixes");
    expect(urls()).toEqual([expect.stringContaining("rgid%3Arg")]);
    // Someone looking by name does not take that away
    await releasesNamed("Band", "Debut?", { refresh: true });
    expect(releasesHeld("Band", "Debut?")).toMatchObject([{ id: "r" }]);
  });

  it("search by name when the matched group has no release to offer", async () => {
    issue("Band", "Debut");
    await run("albums");
    asked.mockClear();
    asked.mockImplementationOnce(async () => ({ releases: [] }));
    await run("fixes");
    expect(urls()).toEqual([expect.stringContaining("rgid%3Arg"), expect.stringContaining("/release?query=release")]);
    expect(releasesHeld("Band", "Debut")).toMatchObject([{ id: "r" }]);
  });

  it("take the genre from the rest of a group when the earliest release has none", async () => {
    issue("Band", "Debut");
    await run("albums");
    asked.mockImplementationOnce(async () => ({ releases: [{ id: "later", title: "Debut", date: "2010", tags: [{ name: "rock", count: 2 }] }, { id: "first", title: "Debut", date: "1999" }] }));
    await run("fixes");
    expect(releasesHeld("Band", "Debut")).toMatchObject([{ id: "first", genre: "rock" }, { id: "later", genre: "rock" }]);
  });

  it("all run in order, noting the one that cannot", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ items: [], total: 0 }));
    await run("all");
    // No ListenBrainz token here
    expect(statusOf("all")).toMatchObject({ error: null, result: { failed: [{ error: "Similar artists: LISTENBRAINZ_TOKEN is not set" }] } });
    for (const id of ["photos", "artists", "albums", "fixes", "search"]) expect(statusOf(id)).toMatchObject({ running: false, at: expect.any(Number), error: null });
    expect((await call(POST, "all", "some")).status).toBe(400);
  });

  it("all say how many items failed", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ items: [], total: 0 }));
    asked.mockRejectedValue(new Error("busy"));
    await run("all");
    asked.mockImplementation(async (url) => answers.find(([part]) => url.includes(part))?.[1] ?? {});
    expect(statusOf("all").result).toMatchObject({ failed: expect.arrayContaining([{ error: "Artists: 1 failed: busy" }]) });
  });

  it.each(["all", "photos"])("all, while waiting for a run of another's, end when %s is stopped", async (stopped) => {
    start("photos", {}, ({ signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason))));
    await call(POST, "all");
    await vi.waitFor(() => expect(statusOf("all").done).toBe(1));
    stop(stopped);
    await ended("all");
    expect(statusOf("all").error).toBe(stopped === "all" ? "Stopped" : "Artist photos was stopped");
    expect(statusOf("artists").at).toBeNull();
    stop("photos");
    await ended("photos");
  });

  it("all stop together", async () => {
    await fs.mkdir(root + "/music/Other", { recursive: true });
    let answer!: (body: object) => void;
    asked.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    await call(POST, "all");
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    stop("all");
    answer({});
    await ended("all");
    await ended("artists");
    expect(statusOf("all").error).toBe("Stopped");
    expect(statusOf("artists").error).toBe("Stopped");
    expect(statusOf("albums").at).toBeNull();
  });

  it("are listed, and refuse what they are not or cannot do", async () => {
    const { runners } = await (await GET()).json();
    expect(runners.map((r: { id: string }) => r.id)).toEqual(["all", "artists", "albums", "similar", "photos", "fixes", "search"]);
    expect((await call(POST, "constructor")).status).toBe(400);
    expect((await call(DELETE, "nope")).status).toBe(400);
    expect((await call(POST, "similar")).status).toBe(503);
  });

  it("keep and index the photos saved before a stop, of artists Discover has not read yet", async () => {
    await fs.mkdir(root + "/music/Friend", { recursive: true });
    const state = await getState();
    state.artists = { Band: { mbid: "b", at: Date.now() }, Friend: { mbid: "f", at: Date.now() } };
    asked.mockResolvedValue({ relations: [{ type: "image", url: { resource: "https://commons.wikimedia.org/wiki/File:x.jpg" } }] });
    const web = vi.fn<(url: string) => Promise<Response>>(async (url) => {
      if (!url.includes("Special:FilePath")) return Response.json({});
      stop("photos");
      return new Response(Buffer.from([0xff, 0xd8, 0xff, 1]));
    });
    vi.stubGlobal("fetch", web);
    await call(POST, "photos");
    await ended("photos");
    expect(statusOf("photos").error).toBe("Stopped");
    expect(await fs.readdir(root + "/music/Band")).toContain("artist.jpg");
    expect(await fs.readdir(root + "/music/Friend")).toEqual([]);
    expect(web.mock.calls.map(([url]) => url)).toContain("http://preamp/admin/scan");
  });

  it("run once more when the library changes during a run", async () => {
    let finish!: () => void;
    start("artists", {}, () => new Promise<void>((r) => { finish = r; }));
    await Promise.resolve();
    vi.useFakeTimers();
    libraryChanged();
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    finish();
    await vi.waitFor(() => expect(statusOf("artists")).toMatchObject({ running: false, result: { checked: 1 } }));
  });

  it("follow a change to the library only once an admin has run them", async () => {
    await call(POST, "artists");
    await ended("artists");
    await fs.mkdir(root + "/music/Other", { recursive: true });
    vi.useFakeTimers();
    libraryChanged();
    libraryChanged();
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    expect(statusOf("artists").running).toBe(true);
    expect(statusOf("albums").running).toBe(false);
    await ended("artists");
    expect(statusOf("artists").result).toMatchObject({ checked: 2 });
  });
});
