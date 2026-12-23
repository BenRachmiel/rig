import { describe, it, expect, vi, afterEach } from "vitest";
import { discoverApi } from "./discover-api";

afterEach(() => vi.unstubAllGlobals());

describe("discoverApi errors", () => {
  it("shows the route's error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Cannot read x" }, { status: 500 })));
    await expect(discoverApi.clusters()).rejects.toThrow(/^Cannot read x$/);
  });

  it("falls back to the status and body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Bad gateway", { status: 502 })));
    await expect(discoverApi.clusters()).rejects.toThrow("502 Bad gateway");
  });
});
