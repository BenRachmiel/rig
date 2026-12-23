import { describe, it, expect, vi, beforeEach } from "vitest";
import { listeningApi, localTzMinutes } from "./listening-api";
import { demoListening } from "./listening-demo";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("listeningApi.get", () => {
  it("requests the range with the caller's timezone offset", async () => {
    const stats = demoListening("30d");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(stats), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await listeningApi.get("30d", 120, "Europe/Amsterdam");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/preamp/listening?range=30d&tz=120&zone=Europe%2FAmsterdam");
    expect(result.totals.plays).toBe(stats.totals.plays);
  });

  it("throws on a non-ok response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad range", { status: 400 })));
    await expect(listeningApi.get("7d", 0)).rejects.toThrow("400");
  });
});

describe("localTzMinutes", () => {
  it("is minutes east of UTC, the opposite sign of getTimezoneOffset", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-120);
    expect(localTzMinutes()).toBe(120);
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(300);
    expect(localTzMinutes()).toBe(-300);
  });
});

describe("demoListening", () => {
  it.each([
    ["7d", 7, "day"],
    ["30d", 30, "day"],
    ["90d", 90, "day"],
    ["1y", 12, "month"],
  ] as const)("shapes %s like the real endpoint", (range, points, bucket) => {
    const d = demoListening(range);
    expect(d.series).toHaveLength(points);
    expect(d.bucket).toBe(bucket);
    expect(d.byHour).toHaveLength(24);
    expect(d.totals.plays).toBe(d.series.reduce((n, p) => n + p.plays, 0));
    const plays = d.topSongs.map((s) => s.plays);
    expect(plays).toEqual([...plays].sort((a, b) => b - a));
  });

  it("is deterministic", () => {
    expect(demoListening("30d")).toEqual(demoListening("30d"));
  });
});
