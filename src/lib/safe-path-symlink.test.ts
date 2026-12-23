import { describe, it, expect, vi, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { root } = await vi.hoisted(async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  return { root: fs.mkdtempSync(path.join(os.tmpdir(), "rig-links-")) };
});
vi.mock("@/lib/env", () => ({ MUSIC_DIR: `${root}/music` }));
const { resolveSafe } = await import("./safe-path");

const music = path.join(root, "music");
const outside = path.join(root, "outside");
fs.mkdirSync(path.join(music, "Artist"), { recursive: true });
fs.mkdirSync(outside);
fs.symlinkSync(outside, path.join(music, "escape"));
fs.symlinkSync(path.join(music, "Artist"), path.join(music, "alias"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("resolveSafe with symlinks", () => {
  it.each(["escape", "escape/file.mp3", "escape/new/dir"])("rejects %s", (p) => {
    expect(resolveSafe(p)).toBeNull();
  });

  it("allows a link that stays inside the library", () => {
    expect(resolveSafe("alias/track.mp3")).toBe(path.join(music, "alias", "track.mp3"));
  });

  it("allows paths that do not exist yet", () => {
    expect(resolveSafe("New/Album")).toBe(path.join(music, "New", "Album"));
  });
});
