import { describe, it, expect, vi, afterAll, beforeEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-api-share-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));

const { closeDb, db } = await import("@/lib/db");
const { DELETE, GET, POST, PUT } = await import("./route");
const { GET: PREVIEW } = await import("./preview/route");

const stats = {
  totals: { plays: 0, seconds: 0 }, topArtists: [], topAlbums: [], topSongs: [], genres: [], series: [], byHour: [], bucket: "day",
};
const me = { id: "5", username: "u", status: "active", admin: false };
let onStats = () => {};
const preamp = vi.fn(async (url: string) => {
  if (url.endsWith("/whoami")) return Response.json(me);
  if (url.includes("getArtists")) return Response.json({ "subsonic-response": { artists: {} } });
  onStats();
  return Response.json(stats);
});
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

describe("editing", () => {
  beforeEach(() => {
    Object.assign(me, { id: "5", status: "active" });
    onStats = () => {};
  });

  it("changes name and choice under the same link", async () => {
    const first = await pageOf(await POST(as("erin", { name: "Erin" })));
    const edited = await pageOf(await POST(as("erin", { name: "E", showWhen: true, token: first.token })));
    expect(edited).toMatchObject({ token: first.token, name: "E", showWhen: true });
  });

  it("does not bring back a page that is gone", async () => {
    const { token } = await pageOf(await POST(as("erin", { name: "Erin" })));
    await DELETE(as("erin"));
    expect((await POST(as("erin", { name: "E", token }))).status).toBe(404);
    expect(await pageOf(await GET(as("erin")))).toBeNull();
  });

  it("dates the page by its owner's clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-04T23:30:00Z") });
    const page = await pageOf(await POST(as("erin", { name: "Erin", zone: "Asia/Tokyo" })));
    expect(page.asOf).toBe("2026-03-05");
    expect((await pageOf(await PUT(as("erin", { tz: "-60" })))).asOf).toBe("2026-03-04");
    vi.useRealTimers();
  });
});

describe("what becomes of an account", () => {
  beforeEach(async () => {
    Object.assign(me, { id: "5", status: "active" });
    onStats = () => {};
    await DELETE(as("carol"));
    await POST(as("carol", { name: "Carol" }));
  });
  const stored = async () => (await pageOf(await GET(as("carol")))) as { asOf: string } | null;

  it("drops the page of an earlier account on looking", async () => {
    me.id = "6";
    expect(await stored()).toBeNull();
    me.id = "5";
    expect(await stored()).toBeNull();
  });

  it("drops it on refreshing too", async () => {
    me.id = "6";
    expect((await PUT(as("carol"))).status).toBe(404);
  });

  it.each([
    ["publicizing", () => POST(as("carol", { name: "Again" }))],
    ["refreshing", () => PUT(as("carol"))],
  ])("stores nothing for someone shut out while %s", async (_, act) => {
    await DELETE(as("carol"));
    await POST(as("carol", { name: "Carol" }));
    // What rig's own disabling does, landing between the two checks
    onStats = () => {
      me.status = "disabled";
      db().exec("DELETE FROM public_stats");
    };
    expect((await act()).status).toBe(403);
    expect(db().prepare("SELECT count(*) AS n FROM public_stats").get()).toEqual({ n: 0 });
  });
});

describe("an account deleted while its stats are read", () => {
  it.each([
    ["publicizing", () => POST(as("frank", { name: "Frank" }))],
    ["refreshing", () => PUT(as("frank"))],
  ])("gets no page from %s", async (_, act) => {
    Object.assign(me, { id: "5", status: "active" });
    onStats = () => {};
    await POST(as("frank", { name: "Frank" }));
    onStats = () => {
      me.id = "6";
    };
    expect((await act()).status).toBe(409);
    expect(await pageOf(await GET(as("frank")))).toBeNull();
  });
});

describe("showing when", () => {
  it("is off unless asked for, and kept by a refresh", async () => {
    Object.assign(me, { id: "5", status: "active" });
    onStats = () => {};
    const off = await pageOf(await POST(as("dan", { name: "Dan", showWhen: "yes" })));
    expect(off.showWhen).toBe(false);
    expect((await pageOf(await PUT(as("dan", { zone: "UTC" })))).showWhen).toBe(false);
    expect((await pageOf(await POST(as("dan", { name: "Dan", showWhen: true })))).showWhen).toBe(true);
    expect((await pageOf(await PUT(as("dan")))).showWhen).toBe(true);
  });

  it("is what the preview is told", async () => {
    const preview = async (query: string) =>
      (await (await PREVIEW(new Request(`http://rig/api/share/preview${query}`))).json()).snapshot;
    expect((await preview("")).ranges.all).not.toHaveProperty("byHour");
    expect((await preview("?showWhen=true&zone=UTC")).ranges.all).toHaveProperty("byHour");
    expect(preamp.mock.calls.filter(([url]) => url.includes("/admin/listening")).at(-1)![0]).toContain("zone=UTC");
  });
});
