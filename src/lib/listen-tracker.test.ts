import { describe, it, expect, vi } from "vitest";
import { createListenTracker } from "./listen-tracker";

/** Advance playback to `to` seconds in 1 s steps, like timeupdate while playing. */
function playTo(t: ReturnType<typeof createListenTracker>, from: number, to: number) {
  for (let p = from + 1; p <= to; p++) t.tick(p);
}

describe("createListenTracker", () => {
  it("submits once, with the start time, when half of a track has played", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("s1", 200, 1_700_000_000_000);

    playTo(t, 0, 99);
    expect(submit).not.toHaveBeenCalled();
    playTo(t, 99, 200);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith("s1", 1_700_000_000_000);
  });

  it("submits long tracks after 4 minutes, not half", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("long", 1200, 5);

    playTo(t, 0, 239);
    expect(submit).not.toHaveBeenCalled();
    playTo(t, 239, 241);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("never submits tracks shorter than 30 seconds", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("short", 29, 5);
    playTo(t, 0, 29);
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not count seeking as listening time", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("s1", 200, 5);

    playTo(t, 0, 20);
    t.tick(150); // scrub forward
    playTo(t, 150, 160);
    expect(submit).not.toHaveBeenCalled(); // only ~30 s actually heard
    t.tick(10); // scrub backward
    playTo(t, 10, 80);
    expect(submit).toHaveBeenCalledTimes(1); // 30 + 70 >= 100
  });

  it("does not carry progress across tracks", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("a", 200, 1);
    playTo(t, 0, 90);
    t.start("b", 200, 2);
    playTo(t, 0, 90);
    expect(submit).not.toHaveBeenCalled();
    playTo(t, 90, 101);
    expect(submit).toHaveBeenCalledWith("b", 2);
  });

  it("counts a repeat of the same track as a new listen", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    t.start("a", 60, 1);
    playTo(t, 0, 31);
    t.start("a", 60, 2);
    playTo(t, 0, 31);
    expect(submit.mock.calls).toEqual([["a", 1], ["a", 2]]);
  });

  it("ignores ticks when nothing is playing or after stop", () => {
    const submit = vi.fn();
    const t = createListenTracker(submit);
    playTo(t, 0, 500);
    t.start("a", 60, 1);
    t.stop();
    playTo(t, 0, 60);
    expect(submit).not.toHaveBeenCalled();
  });
});
