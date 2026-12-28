import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";

const dir = await vi.hoisted(async () => {
  const node = await import("node:fs");
  const os = await import("node:os");
  return node.mkdtempSync(`${os.tmpdir()}/rig-move-`);
});

vi.mock("@/lib/env", () => ({ MUSIC_DIR: dir, PREAMP_ADMIN_URL: "http://preamp:4534" }));
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue({ get: () => null }) }));
vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response()));

import { POST } from "./route";

const move = (body: object) =>
  POST(
    new Request("http://localhost:3000/api/library/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
  );

const put = async (...files: string[]) => {
  for (const file of files) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), file);
  }
};

const tree = async () => {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort();
};

beforeEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir);
});
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

describe("POST /api/library/move", () => {
  it("moves a file and keeps a folder that still has audio", async () => {
    await put("A/X/1.mp3", "A/X/2.mp3", "A/X/cover.jpg");
    const res = await move({ from: "A/X/1.mp3", to: "B/X/1.mp3" });
    expect(await res.json()).toEqual({ ok: true });
    expect(await tree()).toEqual(["A/X/2.mp3", "A/X/cover.jpg", "B/X/1.mp3"]);
  });

  it("takes the cover art with the last track and removes empty folders", async () => {
    await put("A/X/1.mp3", "A/X/cover.jpg", "A/X/folder.png");
    expect((await move({ from: "A/X/1.mp3", to: "B/X/1.mp3" })).status).toBe(200);
    expect(await tree()).toEqual(["B/X/1.mp3", "B/X/cover.jpg", "B/X/folder.png"]);
    await expect(fs.access(path.join(dir, "A"))).rejects.toThrow();
  });

  it("reports a move that worked, and has it indexed, though the tidying up after it failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockClear();
    await put("A/X/1.mp3", "A/X/cover.jpg/not-an-image");
    expect((await move({ from: "A/X/1.mp3", to: "B/X/1.mp3" })).status).toBe(200);
    expect(await tree()).toEqual(["A/X/cover.jpg/not-an-image", "B/X/1.mp3"]);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("http://preamp:4534/admin/scan", expect.anything()));
  });

  it("never overwrites cover art at the destination", async () => {
    await put("A/X/1.mp3", "A/X/cover.jpg", "B/X/cover.jpg");
    expect((await move({ from: "A/X/1.mp3", to: "B/X/1.mp3" })).status).toBe(200);
    expect(await fs.readFile(path.join(dir, "B/X/cover.jpg"), "utf8")).toBe("B/X/cover.jpg");
    expect(await tree()).toContain("A/X/cover.jpg");
  });

  it("leaves artist art alone while there are albums below it", async () => {
    await put("A/loose.mp3", "A/folder.jpg", "A/X/1.mp3");
    expect((await move({ from: "A/loose.mp3", to: "B/loose.mp3" })).status).toBe(200);
    expect(await tree()).toEqual(["A/X/1.mp3", "A/folder.jpg", "B/loose.mp3"]);
  });

  it.each([
    ["A/track.mp3", "Artist"],
    ["A/track.mp3", "A/track.flac"],
  ])("refuses to move %s to %s, which changes the audio extension", async (from, to) => {
    await put(from);
    expect((await move({ from, to })).status).toBe(400);
    expect(await tree()).toEqual([from]);
  });

  it("refuses to overwrite an existing destination", async () => {
    await put("A/track.mp3", "B/track.mp3");
    expect((await move({ from: "A/track.mp3", to: "B/track.mp3" })).status).toBe(409);
    expect(await tree()).toEqual(["A/track.mp3", "B/track.mp3"]);
  });

  it("moves a whole album folder", async () => {
    await put("A/X/1.mp3", "A/X/cover.jpg");
    expect((await move({ from: "A/X", to: "B/X" })).status).toBe(200);
    expect(await tree()).toEqual(["B/X/1.mp3", "B/X/cover.jpg"]);
  });

  it("rejects missing from/to", async () => {
    expect((await move({ from: "A/track.mp3" })).status).toBe(400);
  });

  it("rejects a body that is not JSON, or paths that are not text", async () => {
    const res = await POST(new Request("http://localhost:3000/api/library/move", { method: "POST", body: "{" }) as never);
    expect(res.status).toBe(400);
    expect((await move({ from: 1, to: ["B"] })).status).toBe(400);
  });

  it("rejects path traversal in from and to", async () => {
    const res = await move({ from: "../etc/passwd", to: "B/file" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Invalid path");
    expect((await move({ from: "A/file", to: "../../tmp/evil" })).status).toBe(400);
  });

  it("returns 500 when the source does not exist", async () => {
    expect((await move({ from: "nofile.mp3", to: "B/nofile.mp3" })).status).toBe(500);
  });
});

describe("moves at the same time", () => {
  it("never lets one file replace another", async () => {
    await put("A/x/1.mp3", "B/y/1.mp3");
    const results = await Promise.all([
      move({ from: "A/x/1.mp3", to: "C/z/1.mp3" }),
      move({ from: "B/y/1.mp3", to: "C/z/1.mp3" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await tree()).toHaveLength(2);
  });
});
