import { describe, it, expect, vi } from "vitest";
import { nextRequest } from "@/test-helpers";

vi.mock("@/lib/env", () => ({ PREAMP_ADMIN_URL: "http://preamp-admin:4534" }));

import { GET } from "./route";

const call = (path: string, headers: Record<string, string> = {}, upstream = new Response("{}")) => {
  const fetch = vi.fn().mockResolvedValue(upstream);
  vi.stubGlobal("fetch", fetch);
  const endpoint = path.split("?")[0];
  const response = GET(nextRequest(`http://localhost/api/reverb/${path}`, { headers }), {
    params: Promise.resolve({ path: endpoint.split("/") }),
  });
  return { response, fetch };
};

describe("Reverb proxy route", () => {
  it("asks preamp's internal port on behalf of the signed-in user, without any key", async () => {
    const { response, fetch } = call("getAlbum?id=42", { "x-forwarded-user": "abc", "x-forwarded-preferred-username": "Alice" });
    await response;
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("http://preamp-admin:4534/rest/getAlbum");
    expect(Object.fromEntries(url.searchParams)).toEqual({ id: "42", f: "json" });
    const headers: Headers = fetch.mock.calls[0][1].headers;
    expect(headers.get("remote-user")).toBe("abc");
    expect(headers.get("remote-name")).toBe("Alice");
  });

  it("forwards Range headers and leaves binary answers alone", async () => {
    const audio = new Response("audio-data", {
      status: 206,
      headers: { "content-type": "audio/flac", "content-range": "bytes 0-1023/4096", "accept-ranges": "bytes" },
    });
    const { response, fetch } = call("stream?id=99", { range: "bytes=0-1023" }, audio);
    const res = await response;
    expect(fetch.mock.calls[0][1].headers.get("range")).toBe("bytes=0-1023");
    expect(new URL(fetch.mock.calls[0][0]).searchParams.has("f")).toBe(false);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1023/4096");
    expect(res.headers.get("content-type")).toBe("audio/flac");
  });

  it("lets the browser keep a stream, checking it on each use", async () => {
    const modified = "Mon, 28 Dec 2026 12:00:00 GMT";
    const audio = new Response("x", { headers: { "content-type": "audio/mpeg", "last-modified": modified } });
    const res = await call("stream?id=99", {}, audio).response;
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    expect(res.headers.get("last-modified")).toBe(modified);

    const { response, fetch } = call("stream?id=99", { "if-modified-since": modified }, new Response(null, { status: 304 }));
    expect((await response).status).toBe(304);
    expect(fetch.mock.calls[0][1].headers.get("if-modified-since")).toBe(modified);
  });

  it.each(["getUser", "startScan", "createPlaylist"])("refuses %s", async (endpoint) => {
    const { response, fetch } = call(endpoint);
    expect((await response).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("cover art caching", () => {
  it.each([
    ["getCoverArt", 200, "image/jpeg", "private, max-age=3600"],
    ["getCoverArt", 404, "text/plain", null],
    // preamp reports Subsonic errors as HTTP 200 with an XML body
    ["getCoverArt", 200, "application/xml", null],
    ["getAlbum", 200, "application/json", null],
  ])("%s with status %i and type %s sends cache-control %s", async (endpoint, status, type, expected) => {
    const { response } = call(`${endpoint}?id=1`, {}, new Response("x", { status, headers: { "content-type": type } }));
    expect((await response).headers.get("cache-control")).toBe(expected);
  });
});
