import { describe, it, expect, vi } from "vitest";
import { releaseBlobSrc } from "./blob-src";

describe("releaseBlobSrc", () => {
  it("revokes the blob URL an element is holding", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    releaseBlobSrc({ src: "blob:http://rig/abc" });
    expect(revoke).toHaveBeenCalledWith("blob:http://rig/abc");
    revoke.mockRestore();
  });

  it("leaves other sources alone", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    releaseBlobSrc({ src: "" });
    releaseBlobSrc({ src: "http://rig/api/reverb/stream?id=1" });
    expect(revoke).not.toHaveBeenCalled();
    revoke.mockRestore();
  });
});
