import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rig-public-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const { closeDb, db } = await import("@/lib/db");
const { publish, turnOff } = await import("@/lib/public-stats");
const { GET } = await import("./route");

afterAll(() => {
  closeDb();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const empty = { plays: 0, seconds: 0, artists: [], albums: [], tracks: [], genres: [] };
const snapshot = { "30d": empty, "1y": empty, all: empty };
const user = { subject: "sub-1", id: "1" };
const get = (token: string, query = "", headers?: HeadersInit) =>
  GET(new Request(`http://rig/s/${token}${query}`, { headers }), { params: Promise.resolve({ token }) });

describe("GET /s/<token>", () => {
  it("serves the stored page without asking anyone, whoever is named", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const { token } = publish(db(), user, "Listener", snapshot);
    const res = await get(token, "?range=bogus&theme=bogus", { "x-forwarded-user": "admin" });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<h1>Listener</h1>");
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer",
    });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("answers a removed page and a made-up one alike", async () => {
    const { token } = publish(db(), user, "Listener", snapshot);
    turnOff(db(), user.subject);
    const [removed, unknown] = await Promise.all([get(token), get("nonsense")]);
    expect([removed.status, unknown.status]).toEqual([404, 404]);
    expect(await removed.text()).toBe(await unknown.text());
    expect([...removed.headers]).toEqual([...unknown.headers]);
  });
});
