import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { listInbox, removeFromInbox } from "./inbox-files";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "rig-inbox-"));
const inbox = path.join(root, "inbox");
const exists = (p: string) => fs.lstat(p).then(() => true, () => false);
afterAll(() => fs.rm(root, { recursive: true, force: true }));

beforeEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(path.join(inbox, "Album", "CD1"), { recursive: true });
  await fs.mkdir(path.join(root, "library"));
  await fs.writeFile(path.join(root, "library", "keep.mp3"), "x");
  await fs.writeFile(path.join(inbox, "Album", "a.log"), "log");
  await fs.writeFile(path.join(inbox, ".hidden"), "");
  await fs.symlink(path.join(root, "library"), path.join(inbox, "link"));
});

describe("the inbox browser", () => {
  it("lists a level, folders first, without hidden entries", async () => {
    expect((await listInbox(inbox, "")).map((e) => [e.name, e.dir])).toEqual([["Album", true], ["link", false]]);
    expect((await listInbox(inbox, "Album")).map((e) => e.path)).toEqual(["Album/CD1", "Album/a.log"]);
  });

  it("deletes a file, a folder, or a link but not what it points to", async () => {
    expect(await removeFromInbox(inbox, "Album/a.log")).toBe("Album/a.log");
    expect(await removeFromInbox(inbox, "Album/")).toBe("Album");
    await removeFromInbox(inbox, "link");
    expect(await fs.readdir(inbox)).toEqual([".hidden"]);
    expect(await exists(path.join(root, "library", "keep.mp3"))).toBe(true);
  });

  it("refuses anything outside, the inbox itself and hidden entries", async () => {
    for (const bad of ["", ".", "..", "../library", "Album/../..", "/etc/passwd", ".hidden", "link/keep.mp3"]) {
      await expect(removeFromInbox(inbox, bad), bad).rejects.toThrow("Not something in the inbox");
    }
    await expect(removeFromInbox(inbox, "gone")).rejects.toThrow("No longer there");
    await expect(listInbox(inbox, "link")).rejects.toThrow("Not a folder");
    expect(await exists(path.join(root, "library", "keep.mp3"))).toBe(true);
  });

  it("deletes nothing while another copier is at work", async () => {
    await fs.writeFile(path.join(inbox, ".migration-in-progress"), "");
    await expect(removeFromInbox(inbox, "Album")).rejects.toThrow("another copy is running");
    expect(await exists(path.join(inbox, "Album"))).toBe(true);
  });
});
