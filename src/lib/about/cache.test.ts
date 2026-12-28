import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached } from "./cache";

const about = { article: null, links: [] };
const newer = { article: null, links: [{ label: "L", url: "u" }] };
const DAY_MS = 24 * 60 * 60 * 1000;
const down = async () => { throw new Error("down"); };
let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "about-"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("cached", () => {
  it("asks once, misses included, while the answer is fresh", async () => {
    const find = vi.fn(async () => null);
    await Promise.all([cached(dir, ["a"], find, { now: 0 }), cached(dir, ["a"], find, { now: 0 })]);
    await expect(cached(dir, ["a"], find, { now: DAY_MS })).resolves.toEqual({ about: null, at: 0, due: 30 * DAY_MS });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("gives an old answer at once and renews it behind", async () => {
    await cached(dir, ["b"], async () => about, { now: 0 });
    await expect(cached(dir, ["b"], async () => newer, { now: 31 * DAY_MS })).resolves.toMatchObject({ about, at: 0 });
    await vi.waitFor(async () =>
      expect(await cached(dir, ["b"], down, { now: 31 * DAY_MS })).toMatchObject({ about: newer }),
    );
  });

  it("renews on request, and keeps the old answer when that fails", async () => {
    await cached(dir, ["c"], async () => about, { now: 0 });
    await expect(cached(dir, ["c"], async () => newer, { now: 1, refresh: true })).resolves.toMatchObject({ about: newer, at: 1 });
    await expect(cached(dir, ["c"], down, { now: 2, refresh: true })).resolves.toMatchObject({ about: newer, at: 1, failed: true });
  });

  it("does not remember a failure", async () => {
    await expect(cached(dir, ["d"], down)).rejects.toThrow("down");
    await expect(cached(dir, ["d"], async () => about)).resolves.toMatchObject({ about });
  });
});
