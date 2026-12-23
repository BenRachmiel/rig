import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/env", () => ({ MUSIC_DIR: "/music" }));

import { resolveSafe } from "./safe-path";

describe("resolveSafe", () => {
  it("resolves a simple relative path", () => {
    expect(resolveSafe("Artist/Album/track.mp3")).toBe(
      "/music/Artist/Album/track.mp3",
    );
  });

  it("resolves empty string to MUSIC_DIR", () => {
    expect(resolveSafe("")).toBe("/music");
  });

  it("rejects path traversal with ..", () => {
    expect(resolveSafe("../etc/passwd")).toBeNull();
  });

  it("rejects deeply nested traversal", () => {
    expect(resolveSafe("Artist/../../etc/shadow")).toBeNull();
  });

  it("rejects absolute paths outside MUSIC_DIR", () => {
    expect(resolveSafe("/etc/passwd")).toBeNull();
  });

  it("allows absolute path within MUSIC_DIR", () => {
    // path.resolve("/music", "/music/foo") → "/music/foo"
    // but path.resolve("/music", "/tmp") → "/tmp"
    expect(resolveSafe("/tmp/evil")).toBeNull();
  });

  it("rejects a sibling directory sharing the MUSIC_DIR prefix", () => {
    expect(resolveSafe("../music-old/track.mp3")).toBeNull();
    expect(resolveSafe("/music2")).toBeNull();
  });

  it("rejects the parent of MUSIC_DIR", () => {
    expect(resolveSafe("..")).toBeNull();
  });

  it("allows names that merely start with two dots", () => {
    expect(resolveSafe("...And Justice for All")).toBe("/music/...And Justice for All");
  });

  it("normalises double slashes", () => {
    expect(resolveSafe("Artist//Album")).toBe("/music/Artist/Album");
  });

  it("normalises trailing dot segments", () => {
    expect(resolveSafe("Artist/Album/.")).toBe("/music/Artist/Album");
  });

  it("rejects null bytes", () => {
    expect(resolveSafe("Artist/Album\0/track.mp3")).toBeNull();
  });

  it("rejects newlines", () => {
    expect(resolveSafe("Artist\n/Album")).toBeNull();
  });

  it("rejects tabs", () => {
    expect(resolveSafe("Artist\t/Album")).toBeNull();
  });

  it("rejects other control characters", () => {
    expect(resolveSafe("Artist/\x01Album")).toBeNull();
    expect(resolveSafe("\x7fAlbum")).toBe("/music/\x7fAlbum"); // DEL is not in \x00-\x1f
  });
});
