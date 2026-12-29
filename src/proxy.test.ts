import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { nextRequest } from "@/test-helpers";
import type { Me } from "@/types/api";

const users: Record<string, Omit<Me, "id" | "username">> = {
  alice: { status: "active", admin: true },
  bob: { status: "active", admin: false },
  carol: { status: "pending", admin: false },
  dan: { status: "disabled", admin: false },
};
const whoami = vi.fn(async (headers: Record<string, string>) => {
  const user = users[headers["remote-user"]];
  if (!user) throw new Error("unreachable");
  return { id: "1", username: headers["remote-user"], ...user };
});
vi.mock("@/lib/whoami", () => ({ whoami: (h: Record<string, string>) => whoami(h) }));

let proxy: typeof import("./proxy").proxy;
beforeEach(async () => {
  vi.resetModules();
  whoami.mockClear();
  ({ proxy } = await import("./proxy"));
});
afterEach(() => vi.useRealTimers());

const request = async (path: string, { method = "GET", user = "alice", site = "" } = {}) => {
  const req = nextRequest(`http://rig${path}`, { method, headers: { "x-forwarded-user": user } });
  if (site) req.headers.set("sec-fetch-site", site);
  return (await proxy(req)).status;
};

describe("cross-site requests", () => {
  it.each(["cross-site", "same-site"])("refuses %s requests", async (site) => {
    expect(await request("/api/library/move", { site })).toBe(403);
  });

  it.each(["same-origin", "none", ""])("allows %s requests", async (site) => {
    expect(await request("/api/library/move", { method: "POST", site })).toBe(200);
  });

  it("leaves a link from another site to a page alone", async () => {
    expect(await request("/ingest", { site: "cross-site" })).toBe(200);
  });
});

describe("a listener", () => {
  const as = (path: string, method = "GET") => request(path, { method, user: "bob" });

  it.each([
    ["GET", "/api/library/browse"],
    ["GET", "/api/library/cover?dir=Artist/Album"],
    ["GET", "/api/library/tags?file=Artist/Album/01.mp3"],
    ["GET", "/api/preamp/stats"],
    ["GET", "/api/preamp/listening"],
    ["GET", "/api/preamp/credentials"],
    ["POST", "/api/reverb/scrobble"],
    ["POST", "/api/preamp/credentials"],
    ["DELETE", "/api/preamp/credentials/abc"],
    ["GET", "/api/share"],
    ["GET", "/api/share/preview"],
    ["POST", "/api/share"],
    ["PUT", "/api/share"],
    ["DELETE", "/api/share"],
  ])("may %s %s", async (method, path) => {
    expect(await as(path, method)).toBe(200);
  });

  it.each([
    ["PATCH", "/api/library/tags"],
    ["POST", "/api/library/move"],
    ["POST", "/api/library/cover"],
    ["PUT", "/api/library/lyrics"],
    ["POST", "/api/library/scan"],
    ["POST", "/api/discover/dismiss"],
    ["POST", "/api/preamp/scan"],
    ["POST", "/api/preamp/credentials-and-more"],
    ["GET", "/api/preamp/users"],
    ["PATCH", "/api/preamp/users/abc"],
    ["GET", "/api/ingest"],
    ["GET", "/api/ingest/files"],
    ["GET", "/api/discover/recommendations"],
    ["POST", "/api/discover/albums"],
    ["GET", "/api/preamp/issues"],
    ["GET", "/api/library/musicbrainz?artist=a&album=b"],
    ["GET", "/api/something-new"],
    ["GET", "/api/library/browse?path=_slskd"],
    ["GET", "/api/library/browse?path=Artist/../_slskd/rip"],
    ["GET", "/api/library/tags?file=_slskd/rip/01.mp3"],
    ["GET", "/api/library/cover?dir=_slskd/rip"],
    ["POST", "/api/something-new"],
    ["GET", "/api/shares"],
    ["DELETE", "/api/shares/abc"],
    ["GET", "/api/share-all"],
  ])("may not %s %s", async (method, path) => {
    expect(await as(path, method)).toBe(403);
  });

  it.each(["/discover", "/ingest", "/library-maintenance"])("is sent from %s to the library", async (path) => {
    expect(await as(path)).toBe(307);
  });
});

it("lets an admin remove anyone's public page", async () => {
  expect(await request("/api/shares/abc", { method: "DELETE" })).toBe(200);
});

it("lets an admin look into the inbox", async () => {
  expect(await request("/api/library/browse?path=_slskd")).toBe(200);
});

describe("an account that is not active", () => {
  it.each(["carol", "dan"])("%s gets nothing but who they are", async (user) => {
    expect(await request("/api/library/browse", { user })).toBe(403);
    expect(await request("/api/reverb/stream", { user })).toBe(403);
    expect(await request("/api/share", { user, method: "POST" })).toBe(403);
    expect(await request("/api/share", { user, method: "DELETE" })).toBe(403);
    expect(await request("/api/me", { user })).toBe(200);
  });

  it("nor does anyone while preamp cannot say who they are", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await request("/api/library/browse", { user: "nobody" })).toBe(503);
    expect(await request("/ingest", { user: "nobody" })).toBe(307);
  });
});

it("lets someone just approved in at once", async () => {
  expect(await request("/api/library/browse", { user: "carol" })).toBe(403);
  users.carol.status = "active";
  expect(await request("/api/library/browse", { user: "carol" })).toBe(200);
  users.carol.status = "pending";
});

it("asks about a user again only after a while, or after a failure", async () => {
  vi.useFakeTimers();
  await request("/api/library/browse");
  await request("/api/library/browse");
  expect(whoami).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(10_001);
  await request("/api/library/browse");
  expect(whoami).toHaveBeenCalledTimes(2);

  vi.spyOn(console, "error").mockImplementation(() => {});
  await request("/api/library/browse", { user: "nobody" });
  await request("/api/library/browse", { user: "nobody" });
  expect(whoami).toHaveBeenCalledTimes(4);
});
