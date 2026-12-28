import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nextRequest } from "@/test-helpers";

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rig-cover-"));
vi.mock("@/lib/safe-path", () => ({ resolveSafe: (p: string) => path.join(dir, p) }));
vi.mock("@/lib/env", () => ({ MUSIC_DIR: dir, INGEST_DIR: "_slskd" }));
vi.mock("@/lib/server-helpers", () => ({ triggerRescan: vi.fn() }));
const { GET, POST } = await import("./route");

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

const upload = (bytes: BlobPart, type: string, into = "artist/album") => {
  const form = new FormData();
  form.set("dir", into);
  form.set("image", new File([bytes], "cover", { type }));
  return POST(new Request("http://rig/api/library/cover", { method: "POST", body: form }) as never);
};
const get = () => GET(nextRequest("http://rig/api/library/cover?dir=artist/album"));

beforeAll(() => fs.mkdir(path.join(dir, "artist", "album"), { recursive: true }));
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

describe("cover route", () => {
  it("serves an uploaded image sandboxed", async () => {
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    const res = await get();
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("content-security-policy")).toBe("sandbox");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("lets the browser keep a cover only until the file changes", async () => {
    await upload(jpeg, "image/jpeg");
    const first = await get();
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const again = () =>
      GET(nextRequest("http://rig/api/library/cover?dir=artist/album", { headers: { "if-none-match": first.headers.get("etag")! } }));
    expect((await again()).status).toBe(304);
    await fs.utimes(path.join(dir, "artist", "album", "cover.jpg"), new Date(0), new Date(0));
    expect((await again()).status).toBe(200);
  });

  it("replaces the cover without leaving a temp file behind", async () => {
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    expect(await fs.readdir(path.join(dir, "artist", "album"))).toEqual(["cover.jpg"]);
  });

  it("embeds the cover in the album's tracks, and names those it could not", async () => {
    await fs.mkdir(path.join(dir, "artist", "album", "disc 2"));
    await fs.writeFile(path.join(dir, "artist", "album", "disc 2", "01.mp3"), new Uint8Array([0xff, 0xfb, 0x90, 0x00]));
    await fs.writeFile(path.join(dir, "artist", "album", "02.flac"), "fLaC");
    const res = await upload(jpeg, "image/jpeg");
    expect(await res.json()).toEqual({ ok: true, unchanged: ["02.flac"] });
    const written = await fs.readFile(path.join(dir, "artist", "album", "disc 2", "01.mp3"));
    expect(written.includes("APIC")).toBe(true);
  });

  it("rejects markup claiming to be an image", async () => {
    expect((await upload("<script>alert(1)</script>", "image/png")).status).toBe(400);
  });

  it("does not serve a cover file that is not an image", async () => {
    await fs.writeFile(path.join(dir, "artist", "album", "cover.jpg"), "<script>alert(1)</script>");
    expect((await get()).status).toBe(404);
  });

  it.each([".", "", "artist", "artist/..", "_slskd/rip"])("writes into no folder but an album's: %j", async (into) => {
    await fs.mkdir(path.join(dir, "_slskd", "rip"), { recursive: true });
    expect((await upload(jpeg, "image/jpeg", into)).status).toBe(400);
  });
});
