import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchAudioBuffer } from "./normalize";

const respond = (body: string, status: number, type: string) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(body, { status, headers: { "content-type": type } }),
  ));

describe("fetchAudioBuffer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the audio bytes", async () => {
    respond("abc", 200, "audio/mpeg");
    const { buffer, blobUrl } = await fetchAudioBuffer("/s");
    expect(buffer.byteLength).toBe(3);
    URL.revokeObjectURL(blobUrl);
  });

  // The service worker owns the cache and its expiry; reading it here would bypass both
  it("goes through fetch even when the Cache API holds a copy", async () => {
    const match = vi.fn().mockResolvedValue(new Response("stale"));
    vi.stubGlobal("window", { caches: {} });
    vi.stubGlobal("caches", { open: async () => ({ match }) });
    respond("fresh!", 200, "audio/mpeg");
    const { buffer, blobUrl } = await fetchAudioBuffer("/s");
    expect(buffer.byteLength).toBe(6);
    URL.revokeObjectURL(blobUrl);
  });

  it("throws on an HTTP error", async () => {
    respond("bad gateway", 502, "audio/mpeg");
    await expect(fetchAudioBuffer("/s")).rejects.toThrow("502");
  });

  it("throws on a Subsonic error sent with status 200", async () => {
    respond("<subsonic-response status=\"failed\"/>", 200, "application/xml");
    await expect(fetchAudioBuffer("/s")).rejects.toThrow("application/xml");
  });
});
