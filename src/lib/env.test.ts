import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("PROXY_HOPS", () => {
  it.each([
    [undefined, 2],
    ["", 2],
    ["null", 2],
    ["0", 2],
    ["-1", 2],
    ["1.5", 2],
    ["1", 1],
    ["3", 3],
  ])("reads %j as %i", async (value, hops) => {
    vi.stubEnv("PROXY_HOPS", value);
    expect((await import("./env")).PROXY_HOPS).toBe(hops);
  });
});
