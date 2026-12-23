import { describe, it, expect, vi, beforeEach } from "vitest";

const scrobble = vi.hoisted(() => vi.fn<(id: string, at: number) => Promise<void>>());
vi.mock("@/lib/reverb-api", () => ({ reverbApi: { scrobble } }));

import { queueScrobble, flushScrobbles } from "./scrobble-queue";

const stored = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
});

beforeEach(() => {
  stored.clear();
  scrobble.mockReset().mockResolvedValue(undefined);
});

describe("scrobble queue", () => {
  it("sends a listen once", async () => {
    await queueScrobble("a", 1);
    await flushScrobbles();
    expect(scrobble.mock.calls).toEqual([["a", 1]]);
  });

  it("keeps a listen that could not be sent, and sends it first next time", async () => {
    scrobble.mockRejectedValueOnce(new Error("offline"));
    await expect(queueScrobble("a", 1)).rejects.toThrow("offline");
    await queueScrobble("b", 2);
    expect(scrobble.mock.calls).toEqual([["a", 1], ["a", 1], ["b", 2]]);
  });

  it("does not send twice, or lose a listen, when one arrives mid-flush", async () => {
    let finish!: () => void;
    scrobble.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const first = queueScrobble("a", 1);
    const second = queueScrobble("b", 2);
    finish();
    await Promise.all([first, second]);
    expect(scrobble.mock.calls).toEqual([["a", 1], ["b", 2]]);
  });
});
