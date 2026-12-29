import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-api-share-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));

const { closeDb } = await import("@/lib/db");
const { DELETE, GET, POST, PUT } = await import("./route");

const stats = { totals: { plays: 0, seconds: 0 }, topArtists: [], topAlbums: [], topSongs: [], genres: [] };
const preamp = vi.fn(async (url: string) =>
  Response.json(url.endsWith("/whoami") ? { id: "5", username: "u", status: "active", admin: false } : stats),
);
vi.stubGlobal("fetch", preamp);

afterAll(() => {
  closeDb();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const as = (user: string, body?: unknown) =>
  new Request("http://rig/api/share", {
    method: body ? "POST" : "GET",
    headers: { "x-forwarded-user": user },
    body: body ? JSON.stringify(body) : undefined,
  });
const pageOf = async (res: Response) => (await res.json()).page;

describe("/api/share", () => {
  it("publishes, refreshes and turns off the caller's page only", async () => {
    expect((await PUT(as("bob"))).status).toBe(404);
    const page = await pageOf(await POST(as("bob", { name: "Bob", user: "alice", snapshot: "forged" })));
    expect(page).toMatchObject({ name: "Bob" });
    expect(await pageOf(await GET(as("alice")))).toBeNull();
    expect(await pageOf(await PUT(as("bob")))).toEqual(page);
    await DELETE(as("alice"));
    expect(await pageOf(await GET(as("bob")))).toEqual(page);
    expect((await DELETE(as("bob"))).status).toBe(204);
    expect(await pageOf(await GET(as("bob")))).toBeNull();
    expect(preamp.mock.calls.every(([url]) => !url.includes("user="))).toBe(true);
  });

  it("refuses a bad name before asking preamp anything", async () => {
    preamp.mockClear();
    expect((await POST(as("bob", { name: " " }))).status).toBe(400);
    expect(preamp).not.toHaveBeenCalled();
  });
});
