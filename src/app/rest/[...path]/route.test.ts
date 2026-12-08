import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/env", () => ({ PREAMP_URL: "http://preamp:4533" }));

import { GET } from "./route";

describe("Subsonic passthrough", () => {
  it("forwards Range and returns the partial-content headers", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response("ab", {
        status: 206,
        headers: { "content-range": "bytes 0-1/10", "accept-ranges": "bytes" },
      }),
    );
    vi.stubGlobal("fetch", fetch);

    const res = await GET(
      new Request("http://rig/rest/stream?id=1", { headers: { range: "bytes=0-1" } }),
      { params: Promise.resolve({ path: ["stream"] }) },
    );

    expect(new Headers(fetch.mock.calls[0][1].headers).get("range")).toBe("bytes=0-1");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/10");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
  });
});
