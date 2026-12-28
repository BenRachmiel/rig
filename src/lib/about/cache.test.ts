import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached } from "./cache";

const about = { title: "T", url: "u", text: "x" };
const DAY_MS = 24 * 60 * 60 * 1000;
let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), "about-")); });
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

describe("cached", () => {
  it("asks once, misses included, until the answer is stale", async () => {
    const find = vi.fn(async () => null);
    await Promise.all([cached(dir, ["a"], find, 0), cached(dir, ["a"], find, 0)]);
    await cached(dir, ["a"], find, DAY_MS);
    expect(find).toHaveBeenCalledTimes(1);
    await cached(dir, ["a"], find, 31 * DAY_MS);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it("keeps the old answer when a refresh fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await cached(dir, ["c"], async () => about, 0);
    await expect(cached(dir, ["c"], async () => { throw new Error("down"); }, 31 * DAY_MS)).resolves.toEqual(about);
    vi.restoreAllMocks();
  });

  it("does not remember a failure", async () => {
    await expect(cached(dir, ["b"], async () => { throw new Error("down"); })).rejects.toThrow("down");
    await expect(cached(dir, ["b"], async () => about)).resolves.toEqual(about);
  });
});
