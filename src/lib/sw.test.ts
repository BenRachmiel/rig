import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SOURCE = fs.readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");

/** Run the service worker against an in-memory Cache and a counting network. */
function load({ chromium = true } = {}) {
  const store = new Map<string, Response>();
  const url = (r: Request | string) => (typeof r === "string" ? r : r.url);
  const cache = {
    match: async (r: Request | string) => store.get(url(r))?.clone(),
    put: async (r: Request | string, res: Response) => void store.set(url(r), res),
    delete: async (r: Request | string) => store.delete(url(r)),
    keys: async () => [...store.keys()].map((url) => new Request(url)),
  };
  const fetch = vi.fn<(input: Request | string, init?: { headers: Record<string, string> }) => Promise<Response>>(async () =>
    new Response("audio", { headers: { "content-type": "audio/mpeg" } }));
  const clock = { now: 0 };
  const listeners: Record<string, (e: unknown) => void> = {};
  const context = vm.createContext({
    self: {
      addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
      navigator: chromium ? { userAgentData: {} } : {},
    },
    caches: { open: async () => cache },
    Date: { now: () => clock.now },
    fetch, Request, Response, Headers, URL, console,
    setTimeout: (fn: () => void) => fn(),
  });
  vm.runInContext(SOURCE, context);
  const get = (id: number) =>
    context.audioCacheFirst(new Request(`http://rig/api/reverb/stream?id=${id}`));
  const limit = (name: string) => vm.runInContext(name, context) as number;
  /** Whether the worker answers this request itself rather than leaving it to the browser. */
  const intercepts = (init?: RequestInit, query = "id=1") => {
    const respondWith = vi.fn((answer: Promise<Response>) => { answer.catch(() => {}); });
    listeners.fetch({ request: new Request(`http://rig/api/reverb/stream?${query}`, init), respondWith });
    return respondWith.mock.calls.length > 0;
  };
  const getMeta = () => context.networkFirstMeta(new Request("http://rig/api/reverb/getAlbum?id=1"));
  const range = (header: string, id = 1): Promise<Response> =>
    context.chunkedRange(new Request(`http://rig/api/reverb/stream?id=${id}`, { headers: { Range: header } }));
  return { get, getMeta, store, fetch, clock, limit, intercepts, range, listeners, context };
}

describe("service worker audio cache", () => {
  it("serves a repeat request from cache", async () => {
    const sw = load();
    await sw.get(1);
    await sw.get(1);
    expect(sw.fetch).toHaveBeenCalledTimes(1);
  });

  it("evicts the oldest entries beyond the limit", async () => {
    const sw = load();
    const max = sw.limit("MAX_AUDIO_ENTRIES");
    for (let id = 0; id <= max; id++) await sw.get(id);
    expect(sw.store.size).toBe(max);
    expect(sw.store.has("http://rig/api/reverb/stream?id=0")).toBe(false);
  });

  it("refetches an entry older than the maximum age", async () => {
    const sw = load();
    await sw.get(1);
    sw.clock.now = sw.limit("MAX_AUDIO_AGE_MS") + 1;
    await sw.get(1);
    expect(sw.fetch).toHaveBeenCalledTimes(2);
  });
});

describe("service worker metadata cache", () => {
  const answer = (status: string) => Response.json({ "subsonic-response": { status } });

  it("keeps the last good answer when a later one is an error or a login page", async () => {
    const sw = load();
    sw.fetch.mockResolvedValueOnce(answer("ok"));
    await sw.getMeta();
    sw.fetch.mockResolvedValueOnce(answer("failed"));
    await sw.getMeta();
    sw.fetch.mockResolvedValueOnce(new Response("<html>sign in</html>"));
    await sw.getMeta();
    sw.fetch.mockRejectedValueOnce(new TypeError("offline"));
    const cached = await sw.getMeta();
    expect((await cached.json())["subsonic-response"].status).toBe("ok");
  });
});

describe("service worker audio routing", () => {
  it("caches whole-file fetches", () => {
    expect(load().intercepts()).toBe(true);
  });

  const ranged = { headers: { Range: "bytes=0-" } };

  it("answers the ranges of a whole track, but not of a clip", () => {
    expect(load().intercepts(ranged)).toBe(true);
    expect(load().intercepts(ranged, "id=1&startTime=30&duration=20")).toBe(false);
  });

  // Taking over a playing page mixes two workers' answers in one stream, which the player cannot survive
  it("waits for pages to close before taking over", () => {
    const sw = load();
    expect(sw.listeners.install).toBeUndefined();
    let claimed = false;
    sw.context.self.clients = { claim: () => { claimed = true; } };
    let done: Promise<unknown> | undefined;
    sw.context.caches.keys = async () => [];
    sw.listeners.activate({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    return done!.then(() => expect(claimed).toBe(false));
  });

  it("leaves Range requests to browsers that are not known to resume a short answer", () => {
    expect(load({ chromium: false }).intercepts(ranged)).toBe(false);
  });
});

describe("service worker track pieces", () => {
  /** A server holding one file of `size` bytes, which can be replaced. */
  function serving(size: number) {
    const sw = load();
    const file = { size, modified: "Mon" };
    const sent: string[] = [];
    sw.fetch.mockImplementation(async (_input, init) => {
      // The request handed on as it came
      if (!init) return new Response("whole");
      const [, from, to] = /bytes=(\d+)-(\d*)/.exec(init!.headers.Range)!;
      const status = init!.headers["If-Modified-Since"] === file.modified ? 304 : 206;
      sent.push(`${from} ${status}`);
      if (status === 304) return new Response(null, { status });
      const end = Math.min(Number(to || file.size - 1), file.size - 1);
      return new Response(new Uint8Array(end - Number(from) + 1), {
        status,
        headers: { "content-type": "audio/mpeg", "content-range": `bytes ${from}-${end}/${file.size}`, "last-modified": file.modified },
      });
    });
    return { ...sw, file, sent, chunk: sw.limit("CHUNK_BYTES") };
  }

  it("answers from the asked byte to the end of its piece, fetching each piece once", async () => {
    const sw = serving(2_500_000);
    expect(sw.chunk).toBe(256 * 1024);
    const [a, b] = await Promise.all([sw.range("bytes=0-"), sw.range("bytes=100-")]);
    expect(a.headers.get("content-range")).toBe(`bytes 0-${sw.chunk - 1}/2500000`);
    expect(b.headers.get("content-range")).toBe(`bytes 100-${sw.chunk - 1}/2500000`);
    expect((await b.arrayBuffer()).byteLength).toBe(sw.chunk - 100);
    // A seek ahead fetches only the piece it lands in
    const last = await sw.range("bytes=2499000-");
    expect(last.headers.get("content-range")).toBe("bytes 2499000-2499999/2500000");
    await sw.range("bytes=100-");
    expect(a.headers.get("x-rig-piece")).toBe("1");
    expect(sw.sent).toEqual(["0 206", `${Math.floor(2_499_000 / sw.chunk) * sw.chunk} 206`, "0 304"]);
  });

  it("answers a closed range", async () => {
    const res = await serving(1000).range("bytes=0-1");
    expect(res.headers.get("content-range")).toBe("bytes 0-1/1000");
  });

  const pieces = (sw: { store: Map<string, Response> }) => [...sw.store.keys()].filter((k) => k.includes("&chunk="));

  it("drops the pieces of a file that has changed", async () => {
    const sw = serving(2_500_000);
    await sw.range("bytes=0-");
    await sw.range(`bytes=${sw.chunk}-`);
    sw.file.modified = "Tue";
    await sw.range("bytes=0-");
    await sw.range(`bytes=${sw.chunk}-`);
    expect(sw.sent).toHaveLength(4);
  });

  it("keeps nothing of a file that changes mid-play", async () => {
    const sw = serving(2_500_000);
    await sw.range("bytes=0-");
    sw.file.modified = "Tue";
    const next = await sw.range(`bytes=${sw.chunk}-`);
    // Still the worker's own answer: the player fails on a stream that changes over to the network's
    expect(next.headers.get("x-rig-piece")).toBe("1");
    expect(pieces(sw)).toEqual([]);
  });

  it("discards a kept piece that does not match the first", async () => {
    const sw = serving(2_500_000);
    await sw.range("bytes=0-");
    await sw.range(`bytes=${sw.chunk}-`);
    const key = pieces(sw).find((k) => k.endsWith("chunk=1"))!;
    const stale = sw.store.get(key)!;
    const headers = new Headers(stale.headers);
    headers.set("last-modified", "Sun");
    sw.store.set(key, new Response(await stale.arrayBuffer(), { headers }));
    await sw.range(`bytes=${sw.chunk}-`);
    expect(sw.sent.filter((s) => s.startsWith(`${sw.chunk} `))).toHaveLength(2);
  });

  it("counts a replay as use, so that the track being replayed is not the first to go", async () => {
    const sw = serving(1000);
    const max = sw.limit("MAX_CHUNKED_TRACKS");
    for (let id = 0; id < max; id++) await sw.range("bytes=0-", id);
    await sw.range("bytes=0-", 0);
    await sw.range("bytes=0-", max);
    expect(pieces(sw).map((k) => k.split("id=")[1]).sort()).toEqual(["0&chunk=0", "2&chunk=0", "3&chunk=0"]);
  });

  it("clears out pieces that belong to no kept track", async () => {
    const sw = serving(1000);
    sw.store.set("http://rig/api/reverb/stream?id=gone&chunk=4", new Response("orphan"));
    await sw.range("bytes=0-");
    expect(pieces(sw)).toEqual(["http://rig/api/reverb/stream?id=1&chunk=0"]);
  });

  it("keeps the pieces of the newest tracks only", async () => {
    const sw = serving(1000);
    const max = sw.limit("MAX_CHUNKED_TRACKS");
    for (let id = 0; id <= max; id++) await sw.range("bytes=0-", id);
    expect(pieces(sw)).toHaveLength(max);
    expect(sw.store.has("http://rig/api/reverb/stream?id=0&chunk=0")).toBe(false);
  });

  it("serves what it has when the network is gone", async () => {
    const sw = serving(1000);
    await sw.range("bytes=0-");
    sw.fetch.mockRejectedValue(new TypeError("offline"));
    expect((await sw.range("bytes=0-")).status).toBe(206);
  });

  it("retries a piece, which the browser would not", async () => {
    const sw = serving(1000);
    sw.fetch.mockRejectedValueOnce(new TypeError("dropped"));
    expect((await sw.range("bytes=0-")).status).toBe(206);
  });

  it("hands over to the server's own answer for a file too large to keep", async () => {
    const sw = serving(100_000_000);
    await sw.range("bytes=0-");
    expect(pieces(sw)).toEqual([]);
    expect(sw.fetch).toHaveBeenCalledTimes(2);
  });
});
