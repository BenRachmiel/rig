import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchAudioBuffer } from "./normalize";

const respond = (body: string, status: number, type: string) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(body, { status, headers: { "content-type": type } }),
  ));

describe("fetchAudioBuffer", () => {
  beforeEach(() => vi.stubGlobal("window", {}));
  afterEach(() => vi.unstubAllGlobals());

  it("returns the audio bytes", async () => {
    respond("abc", 200, "audio/mpeg");
    const { buffer, blobUrl } = await fetchAudioBuffer("/s");
    expect(buffer.byteLength).toBe(3);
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
