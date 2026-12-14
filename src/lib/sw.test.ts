import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SOURCE = fs.readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");

/** Run the service worker against an in-memory Cache and a counting network. */
function load() {
  const store = new Map<string, Response>();
  const cache = {
    match: async (r: Request) => store.get(r.url)?.clone(),
    put: async (r: Request, res: Response) => void store.set(r.url, res),
    delete: async (r: Request) => store.delete(r.url),
    keys: async () => [...store.keys()].map((url) => new Request(url)),
  };
  const fetch = vi.fn(async () =>
    new Response("audio", { headers: { "content-type": "audio/mpeg" } }));
  const clock = { now: 0 };
  const listeners: Record<string, (e: unknown) => void> = {};
  const context = vm.createContext({
    self: { addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; } },
    caches: { open: async () => cache },
    Date: { now: () => clock.now },
    fetch, Request, Response, Headers, URL,
  });
  vm.runInContext(SOURCE, context);
  const get = (id: number) =>
    context.audioCacheFirst(new Request(`http://rig/api/reverb/stream?id=${id}`));
  const limit = (name: string) => vm.runInContext(name, context) as number;
  /** Whether the worker answers this request itself rather than leaving it to the browser. */
  const intercepts = (init?: RequestInit) => {
    const respondWith = vi.fn();
    listeners.fetch({ request: new Request("http://rig/api/reverb/stream?id=1", init), respondWith });
    return respondWith.mock.calls.length > 0;
  };
  return { get, store, fetch, clock, limit, intercepts };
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

describe("service worker audio routing", () => {
  it("caches whole-file fetches", () => {
    expect(load().intercepts()).toBe(true);
  });

  // The <audio> element streams with Range requests; answering them from the cache broke Firefox
  it("leaves the audio element's Range requests to the browser", () => {
    expect(load().intercepts({ headers: { Range: "bytes=0-" } })).toBe(false);
  });
});
