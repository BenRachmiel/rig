import { describe, it, expect } from "vitest";
import { readLimited, upstreamPath } from "./upstream";

describe("upstreamPath", () => {
  it("keeps ordinary segments", () => {
    expect(upstreamPath(["credentials", "abc", "renew"])).toBe("credentials/abc/renew");
    expect(upstreamPath(["ping.view"])).toBe("ping.view");
  });

  it.each([[".."], ["."], [""], ["../debug"], ["a\\b"]])("rejects %j", (segment) => {
    expect(upstreamPath(["credentials", segment])).toBeNull();
  });

  it("encodes what is already encoded, so it cannot decode into a traversal", () => {
    expect(upstreamPath(["..%2fdebug"])).toBe("..%252fdebug");
  });
});

describe("readLimited", () => {
  const post = (body: string) => new Request("http://rig/rest/ping", { method: "POST", body });

  it("returns a body within the limit", async () => {
    expect((await readLimited(post("abc"), 3))?.byteLength).toBe(3);
  });

  it("returns null for a body over the limit", async () => {
    expect(await readLimited(post("abcd"), 3)).toBeNull();
  });
});
