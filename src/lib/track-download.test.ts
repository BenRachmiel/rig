import { describe, it, expect, vi, afterEach } from "vitest";
import { downloadTrack } from "./track-download";

/** A server, behind the service worker, that answers at most two bytes of a range. */
function inPieces(text: string, total = text.length) {
  return vi.fn(async (_url: string, init: { headers: { Range: string }; signal?: AbortSignal }) => {
    init.signal?.throwIfAborted();
    const at = Number(/\d+/.exec(init.headers.Range)![0]);
    const piece = text.slice(at, at + 2);
    return new Response(piece, {
      status: 206,
      headers: { "x-rig-piece": "1", "content-range": `bytes ${at}-${at + piece.length - 1}/${total}` },
    });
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
    const track = await downloadTrack("/s", { onProgress: (f) => seen.push(f) });
    expect(new TextDecoder().decode(track!.buffer())).toBe("abcde");
    expect(fetch.mock.calls.map(([, init]) => init.headers.Range)).toEqual(["bytes=0-", "bytes=2-", "bytes=4-"]);
    expect(seen).toEqual([0.4, 0.8, 1]);
  });

  it("hands over the file from its start as far as it has come", async () => {
    vi.stubGlobal("fetch", inPieces("abcde"));
    vi.stubGlobal("navigator", chromium);
    const seen: string[] = [];
    await downloadTrack("/s", { onProgress: (_, soFar) => seen.push(new TextDecoder().decode(soFar())) });
    expect(seen).toEqual(["ab", "abcd", "abcde"]);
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

  it.each([
    ["a file the worker leaves to stream", new Response("abc", { status: 206, headers: { "content-range": "bytes 0-2/3" } })],
    ["an older worker, which passes ranges to the server", new Response("abc", { status: 206, headers: { "content-range": "bytes 0-2/3", "accept-ranges": "bytes" } })],
  ])("gives up on %s", async (_, answer) => {
    const fetch = vi.fn(async () => answer);
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    expect(await downloadTrack("/s")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
    expect(answer.bodyUsed).toBe(true);
  });

  it("is one download for everybody asking at once, each with a buffer to decode", async () => {
    const fetch = inPieces("abcde");
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    const [a, b] = await Promise.all([downloadTrack("/s"), downloadTrack("/s")]);
    expect(fetch).toHaveBeenCalledTimes(3);
    const first = a!.buffer();
    first.transfer();
    expect(new TextDecoder().decode(b!.buffer())).toBe("abcde");
  });

  it("goes on while anybody still wants it", async () => {
    const fetch = inPieces("abcde");
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", chromium);
    const abort = new AbortController();
    const quitter = downloadTrack("/s", { signal: abort.signal });
    const stayer = downloadTrack("/s");
    abort.abort();
    await expect(quitter).rejects.toThrow();
    expect(new TextDecoder().decode((await stayer)!.buffer())).toBe("abcde");
  });

  it("fails rather than join two versions of a file", async () => {
    const answer = (total: number) =>
      new Response("ab", { status: 206, headers: { "x-rig-piece": "1", "content-range": `bytes 0-1/${total}` } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(answer(6)).mockResolvedValueOnce(answer(4)));
    vi.stubGlobal("navigator", chromium);
    await expect(downloadTrack("/s")).rejects.toThrow("changed");
  });

  it("fails on anything but the range asked for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("sign in")));
    vi.stubGlobal("navigator", chromium);
    await expect(downloadTrack("/s")).rejects.toThrow("200");
  });
});
