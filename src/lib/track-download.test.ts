import { describe, it, expect, vi, afterEach } from "vitest";
import { downloadTrack } from "./track-download";

/** A server, behind the service worker, that answers at most two bytes of a range. */
function inPieces(text: string, total = text.length) {
  return vi.fn(async (_url: string, init: { headers: { Range: string }; signal?: AbortSignal }) => {
    init.signal?.throwIfAborted();
    const at = Number(/\d+/.exec(init.headers.Range)![0]);
    const piece = text.slice(at, at + 2);
    return new Response(piece, { status: 206, headers: { "content-range": `bytes ${at}-${at + piece.length - 1}/${total}` } });
  });
}

const chromium = { userAgentData: {}, serviceWorker: { controller: {} } };

describe("downloadTrack", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks piece after piece until it has the whole track", async () => {
    const fetch = inPieces("abcde");
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    const seen: number[] = [];
    const buffer = await downloadTrack("/s", { onProgress: (f) => seen.push(f) });
    expect(new TextDecoder().decode(buffer!)).toBe("abcde");
    expect(fetch.mock.calls.map(([, init]) => init.headers.Range)).toEqual(["bytes=0-", "bytes=2-", "bytes=4-"]);
    expect(seen).toEqual([0.4, 0.8, 1]);
  });

  it("stops between pieces when given up", async () => {
    const fetch = inPieces("abcde");
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    const abort = new AbortController();
    await expect(downloadTrack("/s", { signal: abort.signal, onProgress: () => abort.abort() })).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["without a service worker", { userAgentData: {} }],
    ["in a browser whose player does not share it", { serviceWorker: { controller: {} } }],
  ])("downloads nothing %s", async (_, navigator) => {
    const fetch = inPieces("abc");
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", navigator);
    expect(await downloadTrack("/s")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("leaves a very large file to stream", async () => {
    const fetch = inPieces("ab", 1e9);
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    expect(await downloadTrack("/s")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("fails on anything but the range asked for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("sign in")));
    vi.stubGlobal("navigator", chromium);
    await expect(downloadTrack("/s")).rejects.toThrow("200");
  });
});
