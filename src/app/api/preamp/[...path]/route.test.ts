import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/env", () => ({ PREAMP_ADMIN_URL: "http://preamp:4534" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { GET } from "./route";

const get = (path: string) =>
  GET(new Request(`http://rig/api/preamp/${path}`), { params: Promise.resolve({ path: path.split("/") }) });

describe("preamp admin proxy", () => {
  // Every admin resource the UI calls; one missing here breaks its page
  it.each(["whoami", "credentials", "stats", "scan", "issues", "listening", "users"])("forwards %s", async (resource) => {
    const upstream = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", upstream);
    expect((await get(resource)).status).toBe(200);
    expect(upstream.mock.calls[0][0]).toBe(`http://preamp:4534/admin/${resource}`);
  });

  it("refuses anything else", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await get("playhistory")).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
