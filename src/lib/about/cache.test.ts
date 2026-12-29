import fs from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/lib/db";
import { cached } from "./cache";
import type { Found } from "./lookup";

const dir = await vi.hoisted(async () => (await import("node:fs/promises")).mkdtemp((await import("node:os")).tmpdir() + "/about-"));
vi.mock("@/lib/env", () => ({ DATA_DIR: dir }));

const old: Found = { entity: "artist", mbid: "a", article: null };
const newer: Found = { entity: "artist", mbid: "b", article: null };
const DAY_MS = 24 * 60 * 60 * 1000;
const down = async () => { throw new Error("down"); };
const ask = (key: string, find: Parameters<typeof cached>[2], options = {}) => cached(db(), () => [key], find, options);

beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(async () => {
  vi.restoreAllMocks();
  closeDb();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("cached", () => {
  it("asks once, misses included, while the answer is fresh", async () => {
    const find = vi.fn(async () => null);
    await Promise.all([ask("a", find, { now: 0 }), ask("a", find, { now: 0 })]);
    await expect(ask("a", find, { now: DAY_MS })).resolves.toEqual({ found: null, at: 0, due: 30 * DAY_MS });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("gives an old answer at once and renews it behind", async () => {
    await ask("b", async () => old, { now: 0 });
    await expect(ask("b", async () => newer, { now: 31 * DAY_MS })).resolves.toMatchObject({ found: old, at: 0 });
    await vi.waitFor(async () => expect(await ask("b", down, { now: 31 * DAY_MS })).toMatchObject({ found: newer }));
  });

  it("renews on request, and keeps the old answer when that fails", async () => {
    await ask("c", async () => old, { now: 0 });
    await expect(ask("c", async () => newer, { now: 1, refresh: true })).resolves.toMatchObject({ found: newer, at: 1 });
    await expect(ask("c", down, { now: 2, refresh: true })).resolves.toMatchObject({ found: newer, at: 1, failed: true });
  });

  it("asks again once its subject is known differently, and keeps what the lookup learnt", async () => {
    let id = "";
    const parts = () => ["a", id];
    const find = vi.fn(async () => ((id = "learnt"), old));
    await cached(db(), parts, find, { now: 0 });
    await cached(db(), parts, find, { now: 1 });
    expect(find).toHaveBeenCalledTimes(1);
    id = "corrected";
    await cached(db(), parts, find, { now: 2 });
    expect(find).toHaveBeenCalledTimes(2);
  });

  it("fills gaps by leaving any answer, however old, and asking again after a miss", async () => {
    await ask("kept", async () => old, { now: 0 });
    await expect(ask("kept", down, { now: 90 * DAY_MS, gaps: true, wait: true })).resolves.toMatchObject({ found: old, at: 0 });
    await ask("missed", async () => null, { now: 0 });
    await expect(ask("missed", async () => newer, { now: 1, gaps: true, wait: true })).resolves.toMatchObject({ found: newer, at: 1 });
  });

  it("does not remember a failure", async () => {
    await expect(ask("d", down)).rejects.toThrow("down");
    await expect(ask("d", async () => old)).resolves.toMatchObject({ found: old });
  });
});
