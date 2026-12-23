import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nextRequest } from "@/test-helpers";

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rig-cover-"));
vi.mock("@/lib/safe-path", () => ({ resolveSafe: (p: string) => path.join(dir, p) }));
vi.mock("@/lib/server-helpers", () => ({ triggerRescan: vi.fn() }));
const { GET, POST } = await import("./route");

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

const upload = (bytes: BlobPart, type: string) => {
  const form = new FormData();
  form.set("dir", "album");
  form.set("image", new File([bytes], "cover", { type }));
  return POST(new Request("http://rig/api/library/cover", { method: "POST", body: form }) as never);
};
const get = () => GET(nextRequest("http://rig/api/library/cover?dir=album"));

beforeAll(() => fs.mkdir(path.join(dir, "album")));
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

describe("cover route", () => {
  it("serves an uploaded image sandboxed", async () => {
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    const res = await get();
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("content-security-policy")).toBe("sandbox");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("replaces the cover without leaving a temp file behind", async () => {
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    expect((await upload(jpeg, "image/jpeg")).status).toBe(200);
    expect(await fs.readdir(path.join(dir, "album"))).toEqual(["cover.jpg"]);
  });

  it("rejects markup claiming to be an image", async () => {
    expect((await upload("<script>alert(1)</script>", "image/png")).status).toBe(400);
  });

  it("does not serve a cover file that is not an image", async () => {
    await fs.writeFile(path.join(dir, "album", "cover.jpg"), "<script>alert(1)</script>");
    expect((await get()).status).toBe(404);
  });
});
