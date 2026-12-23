import { describe, it, expect } from "vitest";
import { createLatest } from "./latest";

describe("createLatest", () => {
  it("marks an earlier claim stale once a later one is made", () => {
    const claim = createLatest();
    const first = claim();
    expect(first()).toBe(true);
    const second = claim();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
});
