import { describe, it, expect, vi, beforeEach } from "vitest";

const scrobble = vi.hoisted(() => vi.fn<(id: string, at: number) => Promise<void>>());
vi.mock("@/lib/reverb-api", () => ({ reverbApi: { scrobble } }));
const me = vi.hoisted(() => vi.fn<() => Promise<{ id: string; username: string }>>());
vi.mock("@/lib/me", () => ({ me }));

import { RequestError } from "@/lib/read-json";
import { queueScrobble, flushScrobbles } from "./scrobble-queue";

const stored = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
});

beforeEach(() => {
  stored.clear();
  scrobble.mockReset().mockResolvedValue(undefined);
  me.mockReset().mockResolvedValue({ id: "1", username: "Alice" });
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

  it("keeps one user's listens from being sent as another", async () => {
    scrobble.mockRejectedValueOnce(new Error("offline"));
    await expect(queueScrobble("a", 1)).rejects.toThrow("offline");
    me.mockResolvedValue({ id: "2", username: "bob" });
    await queueScrobble("b", 2);
    expect(scrobble.mock.calls).toEqual([["a", 1], ["b", 2]]);
    me.mockResolvedValue({ id: "1", username: "Alice" });
    await flushScrobbles();
    expect(scrobble.mock.calls).toEqual([["a", 1], ["b", 2], ["a", 1]]);
  });

  it("sends what was queued before the user was known, including by an earlier version", async () => {
    stored.set("rig-pending-scrobbles", JSON.stringify([["old", 1]]));
    await queueScrobble("new", 2);
    expect(scrobble.mock.calls).toEqual([["old", 1], ["new", 2]]);
    expect(stored.has("rig-pending-scrobbles")).toBe(false);
  });

  it("drops a listen to a song preamp no longer has, which would hold up the rest for good", async () => {
    scrobble.mockRejectedValueOnce(new RequestError("offline", 502));
    await expect(queueScrobble("gone", 1)).rejects.toThrow("offline");
    scrobble.mockRejectedValueOnce(new RequestError("song not found", 200, 70));
    await queueScrobble("b", 2);
    await flushScrobbles();
    expect(scrobble.mock.calls).toEqual([["gone", 1], ["gone", 1], ["b", 2]]);
  });

  it("keeps a listen when preamp fails in any other way", async () => {
    scrobble.mockRejectedValueOnce(new RequestError("internal error", 200, 0));
    await expect(queueScrobble("a", 1)).rejects.toThrow("internal error");
    await flushScrobbles();
    expect(scrobble.mock.calls).toEqual([["a", 1], ["a", 1]]);
  });
});
