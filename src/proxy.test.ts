import { describe, it, expect, vi } from "vitest";
import { nextRequest } from "@/test-helpers";

vi.mock("@/lib/env", () => ({ ADMIN_USERS: ["Alice"] }));

import { proxy } from "./proxy";

const request = (path: string, { method = "GET", user = "Alice", site = "" } = {}) => {
  const req = nextRequest(`http://rig${path}`, { method, headers: { "x-forwarded-preferred-username": user } });
  if (site) req.headers.set("sec-fetch-site", site);
  return proxy(req).status;
};

describe("cross-site requests", () => {
  it.each(["cross-site", "same-site"])("refuses %s requests", (site) => {
    expect(request("/api/library/move", { site })).toBe(403);
  });

  it.each(["same-origin", "none", ""])("allows %s requests", (site) => {
    expect(request("/api/library/move", { method: "POST", site })).toBe(200);
  });

  it("leaves a link from another site to a page alone", () => {
    expect(request("/ingest", { site: "cross-site" })).toBe(200);
  });
});

describe("a user who is not an admin", () => {
  const as = (path: string, method = "GET") => request(path, { method, user: "bob" });

  it.each([
    ["GET", "/api/library/browse"],
    ["GET", "/api/discover/recommendations"],
    ["GET", "/api/preamp/stats"],
    ["POST", "/api/reverb/scrobble"],
    ["POST", "/api/preamp/credentials"],
    ["DELETE", "/api/preamp/credentials/abc"],
  ])("may %s %s", (method, path) => {
    expect(as(path, method)).toBe(200);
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
    ["GET", "/api/ingest"],
    ["GET", "/api/ingest/files"],
    ["POST", "/api/something-new"],
  ])("may not %s %s", (method, path) => {
    expect(as(path, method)).toBe(403);
  });

  it.each(["/ingest", "/library-maintenance"])("is sent from %s to the library", (path) => {
    expect(as(path)).toBe(307);
  });
});
