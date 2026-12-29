import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/env", () => ({ PREAMP_ADMIN_URL: "http://preamp:4534" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const removeByUser = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => null }));
vi.mock("@/lib/public-stats", () => ({ removeByUser: (_: null, id: string) => removeByUser(id) }));

import { DELETE, GET, PATCH } from "./route";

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

  it.each([
    ["DELETE", DELETE, new Response(null, { status: 204 }), true],
    ["DELETE", DELETE, new Response("{}", { status: 403 }), false],
    ["PATCH", PATCH, Response.json({ status: "disabled" }), true],
    ["PATCH", PATCH, Response.json({ status: "pending" }), true],
    ["PATCH", PATCH, Response.json({ status: "active" }), false],
  ])("%s of a user removes their public page only when it shuts them out (%#)", async (method, handler, answer, removes) => {
    removeByUser.mockClear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer));
    const res = await handler(new Request("http://rig/api/preamp/users/7", { method }), {
      params: Promise.resolve({ path: ["users", "7"] }),
    });
    expect(res.status).toBe(answer.status);
    expect(removeByUser.mock.calls).toEqual(removes ? [["7"]] : []);
  });

  it("refuses anything else", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await get("playhistory")).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
