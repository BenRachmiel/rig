import { describe, it, expect, vi, beforeEach } from "vitest";

const stored = new Map<string, string>();
beforeEach(() => {
  vi.resetModules();
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
  });
});

const alice = { username: "Alice", admin: true };

describe("me", () => {
  it("asks once a page load", async () => {
    const fetch = vi.fn(async () => Response.json(alice));
    vi.stubGlobal("fetch", fetch);
    const { me } = await import("./me");
    expect(await Promise.all([me(), me()])).toEqual([alice, alice]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("answers as last time while the server cannot be reached, then asks again", async () => {
    stored.set("rig-me", JSON.stringify(alice));
    const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(Response.json({ ...alice, admin: false }));
    vi.stubGlobal("fetch", fetch);
    const { me } = await import("./me");
    expect(await me()).toEqual(alice);
    expect((await me()).admin).toBe(false);
  });

  it("fails when it has never had an answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { me } = await import("./me");
    await expect(me()).rejects.toThrow("offline");
  });
});
