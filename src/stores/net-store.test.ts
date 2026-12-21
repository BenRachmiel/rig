import { describe, it, expect } from "vitest";
import { trackRequest, useNetStore } from "./net-store";

describe("trackRequest", () => {
  it("counts a request while it is in flight", async () => {
    let finish!: () => void;
    const p = trackRequest(new Promise<void>((r) => { finish = r; }));
    expect(useNetStore.getState().pending).toBe(1);
    finish();
    await p;
    expect(useNetStore.getState().pending).toBe(0);
  });

  it("releases the count when the request fails, and passes the error on", async () => {
    await expect(trackRequest(Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(useNetStore.getState().pending).toBe(0);
  });
});
