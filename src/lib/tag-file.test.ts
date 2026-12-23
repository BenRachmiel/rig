import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseBuffer } from "music-metadata";
import { embedCover } from "./tag-file";
import { editTag } from "./id3";

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rig-embed-"));
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

const audio = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);
const image = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n]);

async function track(name: string, contents: Buffer) {
  const file = path.join(dir, name);
  await fs.writeFile(file, contents);
  return file;
}

describe("embedCover", () => {
  it("replaces the picture and keeps the other tags and the audio", async () => {
    const file = await track("a.mp3", Buffer.concat([editTag(Buffer.alloc(0), { title: "T", artist: "A" }), audio]));
    await embedCover(file, image(1), "image/jpeg");
    await embedCover(file, image(2), "image/jpeg");

    const written = await fs.readFile(file);
    const { common } = await parseBuffer(written, "audio/mpeg");
    expect(common.title).toBe("T");
    expect(common.artist).toBe("A");
    expect(common.picture).toHaveLength(1);
    expect(Buffer.from(common.picture![0].data)).toEqual(image(2));
    expect(written.subarray(-audio.length)).toEqual(audio);
  });

  it("tags a file that had none", async () => {
    const file = await track("b.mp3", audio);
    await embedCover(file, image(3), "image/png");
    const { common } = await parseBuffer(await fs.readFile(file), "audio/mpeg");
    expect(common.picture?.[0].format).toBe("image/png");
  });

  it("leaves a file it cannot parse untouched", async () => {
    const broken = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 2, 0, 0, 0, 0, 0, 0]), audio]);
    const file = await track("c.mp3", broken);
    await expect(embedCover(file, image(4), "image/jpeg")).rejects.toThrow("Unsupported");
    expect(await fs.readFile(file)).toEqual(broken);
    expect((await fs.readdir(dir)).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});
